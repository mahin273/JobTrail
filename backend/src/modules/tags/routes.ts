import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CreateTagRequestSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  TagListResponseSchema,
  TagSchema,
  UpdateTagRequestSchema,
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
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import * as repo from "./repo.js";

export function registerTagRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/tags",
    tags: ["Tags"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "List tags",
        content: { "application/json": { schema: TagListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const items = await repo.listTags(deps.db, userId);
    return c.json({ items }, 200);
  });

  const createTagRoute = createRoute({
    method: "post",
    path: "/api/v1/tags",
    tags: ["Tags"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateTagRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created tag",
        content: { "application/json": { schema: TagSchema } },
      },
      409: { description: "Tag already exists", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createTagRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const existing = await repo.findTagByName(deps.db, userId, body.name);
    if (existing) {
      throw new AppError(409, "conflict", "A tag with this name already exists.");
    }
    const created = await repo.createTag(deps.db, userId, body);
    return c.json(created, 201);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/tags/{id}",
    tags: ["Tags"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateTagRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated tag",
        content: { "application/json": { schema: TagSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
      409: { description: "Conflict", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const existing = await repo.findTagById(deps.db, userId, id);
    if (!existing) throw new AppError(404, "not_found", "Tag not found.");

    if (body.name && body.name.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await repo.findTagByName(deps.db, userId, body.name);
      if (dup && dup.id !== id) {
        throw new AppError(409, "conflict", "A tag with this name already exists.");
      }
    }

    const updated =
      Object.keys(body).length > 0 ? await repo.updateTag(deps.db, userId, id, body) : existing;
    if (!updated) throw new AppError(404, "not_found", "Tag not found.");
    return c.json(updated, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/tags/{id}",
    tags: ["Tags"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Deleted tag",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const deleted = await repo.deleteTag(deps.db, userId, id);
    if (!deleted) throw new AppError(404, "not_found", "Tag not found.");
    return c.json({ ok: true as const }, 200);
  });
}
