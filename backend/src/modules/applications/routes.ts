import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ApplicationDetailSchema,
  ApplicationListResponseSchema,
  ApplicationStatusSchema,
  BulkApplicationsRequestSchema,
  BulkResultResponseSchema,
  ChangeStatusRequestSchema,
  CreateApplicationRequestSchema,
  CreateNoteRequestSchema,
  DuplicateCheckResponseSchema,
  ErrorResponseSchema,
  IsoDateSchema,
  NoteSchema,
  OkResponseSchema,
  PaginationQuerySchema,
  ReplaceTagsRequestSchema,
  TagListResponseSchema,
  TimelineResponseSchema,
  UpdateApplicationRequestSchema,
  UpdateNoteRequestSchema,
  UuidSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import * as service from "./service.js";

const ListQuerySchema = PaginationQuerySchema.extend({
  status: z
    .union([ApplicationStatusSchema, z.array(ApplicationStatusSchema)])
    .optional(),
  q: z.string().trim().max(200).optional(),
  source: z.string().trim().max(40).optional(),
  priority: z.coerce.number().int().min(1).max(3).optional(),
  company_id: UuidSchema.optional(),
  tag: z.string().trim().max(40).optional(),
  applied_from: IsoDateSchema.optional(),
  applied_to: IsoDateSchema.optional(),
  has_interview: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  stale: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  archived: z.enum(["exclude", "only", "include"]).default("exclude"),
  sort: z
    .enum([
      "updated_at",
      "-updated_at",
      "applied_on",
      "-applied_on",
      "company",
      "-company",
      "priority",
      "-priority",
      "deadline_on",
      "-deadline_on",
    ])
    .default("-updated_at"),
});

export function registerApplicationRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const ctx: service.ApplicationsContext = { db: deps.db, clock: deps.clock };
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  // Register static paths before parameterized {id} paths
  const duplicatesRoute = createRoute({
    method: "get",
    path: "/api/v1/applications/duplicates",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: z.object({
        job_url: z.string().trim().max(2048).optional(),
        company: z.string().trim().max(200).optional(),
        title: z.string().trim().max(200).optional(),
      }),
    },
    responses: {
      200: {
        description: "Potential duplicate applications",
        content: { "application/json": { schema: DuplicateCheckResponseSchema } },
      },
    },
  });

  app.openapi(duplicatesRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const res = await service.checkDuplicates(ctx, userId, query);
    return c.json(res, 200);
  });

  const bulkRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/bulk",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: BulkApplicationsRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Bulk action completed",
        content: { "application/json": { schema: BulkResultResponseSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(bulkRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const res = await service.bulkUpdateApplications(ctx, userId, body);
    return c.json(res, 200);
  });

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/applications",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { query: ListQuerySchema },
    responses: {
      200: {
        description: "List applications (summary fields only)",
        content: { "application/json": { schema: ApplicationListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    // Support repeatable ?status=applied&status=screening
    const rawStatuses = c.req.queries("status");
    const statuses =
      rawStatuses && rawStatuses.length > 0
        ? rawStatuses
        : query.status
          ? Array.isArray(query.status)
            ? query.status
            : [query.status]
          : undefined;

    const res = await service.listApplications(ctx, userId, {
      statuses,
      q: query.q,
      source: query.source,
      priority: query.priority,
      company_id: query.company_id,
      tag: query.tag,
      applied_from: query.applied_from,
      applied_to: query.applied_to,
      has_interview: query.has_interview,
      stale: query.stale,
      archived: query.archived,
      sort: query.sort,
      limit: query.limit,
      offset: query.offset,
    });
    return c.json(res, 200);
  });

  const createAppRoute = createRoute({
    method: "post",
    path: "/api/v1/applications",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateApplicationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created application",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
      404: { description: "Referenced entity not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createAppRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const created = await service.createApplication(ctx, userId, body);
    return c.json(created, 201);
  });

  const getRoute = createRoute({
    method: "get",
    path: "/api/v1/applications/{id}",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      query: z.object({ expand: z.string().max(100).optional() }),
    },
    responses: {
      200: {
        description: "Application detail",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(getRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const { expand } = c.req.valid("query");
    const expandParts = expand ? expand.split(",").map((s) => s.trim()) : undefined;
    const detail = await service.getApplicationDetail(ctx, userId, id, expandParts);
    return c.json(detail, 200);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/applications/{id}",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateApplicationRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated application",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.updateApplication(ctx, userId, id, body);
    return c.json(updated, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/applications/{id}",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      query: z.object({ confirm: z.string().optional() }),
    },
    responses: {
      200: {
        description: "Application permanently deleted",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      400: { description: "Missing confirm=true", content: { "application/json": { schema: ErrorResponseSchema } } },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const { confirm } = c.req.valid("query");
    await service.deleteApplication(ctx, userId, id, confirm === "true");
    return c.json({ ok: true as const }, 200);
  });

  const statusRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/status",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: ChangeStatusRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Status updated",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(statusRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.changeApplicationStatus(ctx, userId, id, body);
    return c.json(updated, 200);
  });

  const archiveRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/archive",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Application archived",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(archiveRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const updated = await service.archiveApplication(ctx, userId, id, true);
    return c.json(updated, 200);
  });

  const unarchiveRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/unarchive",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Application unarchived",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(unarchiveRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const updated = await service.archiveApplication(ctx, userId, id, false);
    return c.json(updated, 200);
  });

  const touchRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/touch",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Application touched",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(touchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const updated = await service.touchApplication(ctx, userId, id);
    return c.json(updated, 200);
  });

  const eventsRoute = createRoute({
    method: "get",
    path: "/api/v1/applications/{id}/events",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Merged status + activity timeline",
        content: { "application/json": { schema: TimelineResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(eventsRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const items = await service.getApplicationTimeline(ctx, userId, id);
    return c.json({ items }, 200);
  });

  const putTagsRoute = createRoute({
    method: "put",
    path: "/api/v1/applications/{id}/tags",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: ReplaceTagsRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Tags replaced",
        content: { "application/json": { schema: TagListResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(putTagsRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const items = await service.replaceApplicationTags(ctx, userId, id, body);
    return c.json({ items }, 200);
  });

  const createNoteRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/notes",
    tags: ["Notes"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: CreateNoteRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Note created",
        content: { "application/json": { schema: NoteSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createNoteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const note = await service.addApplicationNote(ctx, userId, id, body.body);
    return c.json(note, 201);
  });

  const patchNoteRoute = createRoute({
    method: "patch",
    path: "/api/v1/notes/{noteId}",
    tags: ["Notes"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ noteId: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateNoteRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Note updated",
        content: { "application/json": { schema: NoteSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchNoteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { noteId } = c.req.valid("param");
    const body = c.req.valid("json");
    const note = await service.updateApplicationNote(ctx, userId, noteId, body.body);
    return c.json(note, 200);
  });

  const deleteNoteRoute = createRoute({
    method: "delete",
    path: "/api/v1/notes/{noteId}",
    tags: ["Notes"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ noteId: UuidSchema }) },
    responses: {
      200: {
        description: "Note deleted",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteNoteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { noteId } = c.req.valid("param");
    await service.deleteApplicationNote(ctx, userId, noteId);
    return c.json({ ok: true as const }, 200);
  });
}
