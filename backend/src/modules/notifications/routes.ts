import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ErrorResponseSchema,
  NotificationListResponseSchema,
  OkResponseSchema,
  UuidSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import { sql } from "kysely";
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

export function registerNotificationRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/notifications",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: z.object({
        unread: z.enum(["true", "false"]).optional(),
      }),
    },
    responses: {
      200: {
        description: "List notifications",
        content: { "application/json": { schema: NotificationListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { unread } = c.req.valid("query");

    let q = deps.db
      .selectFrom("notifications")
      .selectAll()
      .where("user_id", "=", userId);

    if (unread === "true") {
      q = q.where("read_at", "is", null);
    }

    const [rows, unreadRow] = await Promise.all([
      q.orderBy("created_at", "desc").limit(100).execute(),
      deps.db
        .selectFrom("notifications")
        .select(sql<string>`count(*)`.as("c"))
        .where("user_id", "=", userId)
        .where("read_at", "is", null)
        .executeTakeFirst(),
    ]);

    return c.json(
      {
        items: rows.map((r) => ({
          id: r.id,
          kind: r.kind as "reminder" | "digest" | "stale" | "system",
          title: r.title,
          body: r.body,
          application_id: r.application_id,
          reminder_id: r.reminder_id,
          created_at: r.created_at.toISOString(),
          read_at: r.read_at ? r.read_at.toISOString() : null,
        })),
        unread_count: Number(unreadRow?.c ?? 0),
      },
      200,
    );
  });

  const readAllRoute = createRoute({
    method: "post",
    path: "/api/v1/notifications/read-all",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "All notifications marked read",
        content: { "application/json": { schema: OkResponseSchema } },
      },
    },
  });

  app.openapi(readAllRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    await deps.db
      .updateTable("notifications")
      .set({ read_at: deps.clock.now() })
      .where("user_id", "=", userId)
      .where("read_at", "is", null)
      .execute();
    return c.json({ ok: true as const }, 200);
  });

  const readOneRoute = createRoute({
    method: "post",
    path: "/api/v1/notifications/{id}/read",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Notification marked read",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(readOneRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const res = await deps.db
      .updateTable("notifications")
      .set({ read_at: deps.clock.now() })
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) {
      throw new AppError(404, "not_found", "Notification not found.");
    }
    return c.json({ ok: true as const }, 200);
  });
}
