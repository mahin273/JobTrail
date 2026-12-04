import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CreateInterviewRequestSchema,
  ErrorResponseSchema,
  InterviewListResponseSchema,
  InterviewSchema,
  OkResponseSchema,
  UpdateInterviewRequestSchema,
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

export function registerInterviewRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/interviews",
    tags: ["Interviews"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: z.object({
        from: z.string().datetime({ offset: true }).optional(),
        to: z.string().datetime({ offset: true }).optional(),
      }),
    },
    responses: {
      200: {
        description: "List interviews across applications",
        content: { "application/json": { schema: InterviewListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const items = await service.listInterviews(deps.db, userId, query);
    return c.json({ items }, 200);
  });

  const createInterviewRoute = createRoute({
    method: "post",
    path: "/api/v1/applications/{id}/interviews",
    tags: ["Interviews"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: CreateInterviewRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Interview created + auto reminders scheduled",
        content: { "application/json": { schema: InterviewSchema } },
      },
      400: { description: "Invalid timezone or fields", content: { "application/json": { schema: ErrorResponseSchema } } },
      404: { description: "Application or contact not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createInterviewRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const created = await service.createInterview(deps.db, deps.clock, userId, id, body);
    return c.json(created, 201);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/interviews/{id}",
    tags: ["Interviews"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateInterviewRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Interview updated",
        content: { "application/json": { schema: InterviewSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.updateInterview(deps.db, deps.clock, userId, id, body);
    return c.json(updated, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/interviews/{id}",
    tags: ["Interviews"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Interview deleted",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    await service.deleteInterview(deps.db, userId, id);
    return c.json({ ok: true as const }, 200);
  });
}
