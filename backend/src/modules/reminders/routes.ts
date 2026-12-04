import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CreateReminderRequestSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  ReminderListResponseSchema,
  ReminderSchema,
  SnoozeReminderRequestSchema,
  UpdateReminderRequestSchema,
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

export function registerReminderRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/reminders",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: z.object({
        state: z
          .enum(["open", "overdue", "today", "upcoming", "done", "dismissed", "recent_done"])
          .optional(),
        from: z.string().datetime({ offset: true }).optional(),
        to: z.string().datetime({ offset: true }).optional(),
      }),
    },
    responses: {
      200: {
        description: "List reminders",
        content: { "application/json": { schema: ReminderListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const items = await service.listReminders(deps.db, deps.clock, userId, query);
    return c.json({ items }, 200);
  });

  const createReminderRoute = createRoute({
    method: "post",
    path: "/api/v1/reminders",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateReminderRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Reminder created",
        content: { "application/json": { schema: ReminderSchema } },
      },
      404: { description: "Application not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createReminderRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const created = await service.createReminder(deps.db, deps.clock, userId, body);
    return c.json(created, 201);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/reminders/{id}",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateReminderRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Reminder updated",
        content: { "application/json": { schema: ReminderSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.updateReminder(deps.db, userId, id, body);
    return c.json(updated, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/reminders/{id}",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Reminder deleted",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    await service.deleteReminder(deps.db, userId, id);
    return c.json({ ok: true as const }, 200);
  });

  const doneRoute = createRoute({
    method: "post",
    path: "/api/v1/reminders/{id}/done",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Reminder completed",
        content: { "application/json": { schema: ReminderSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(doneRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const updated = await service.resolveReminder(deps.db, deps.clock, userId, id, "completed");
    return c.json(updated, 200);
  });

  const dismissRoute = createRoute({
    method: "post",
    path: "/api/v1/reminders/{id}/dismiss",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Reminder dismissed",
        content: { "application/json": { schema: ReminderSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(dismissRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const updated = await service.resolveReminder(deps.db, deps.clock, userId, id, "dismissed");
    return c.json(updated, 200);
  });

  const snoozeRoute = createRoute({
    method: "post",
    path: "/api/v1/reminders/{id}/snooze",
    tags: ["Reminders"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: SnoozeReminderRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Reminder snoozed",
        content: { "application/json": { schema: ReminderSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(snoozeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.snoozeReminder(deps.db, deps.clock, userId, id, body);
    return c.json(updated, 200);
  });
}
