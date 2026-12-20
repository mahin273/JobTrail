import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ErrorResponseSchema,
  OkResponseSchema,
  PushConfigResponseSchema,
  PushSubscribeRequestSchema,
  PushUnsubscribeRequestSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import { sql } from "kysely";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import { AppError } from "../../http/errors.js";
import type { Env } from "../../config/env.js";
import type { AppVariables } from "../../http/middleware.js";
import type { Logger } from "../../logger/logger.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import { sendPushToUser, type PushSender } from "./sender.js";

export function registerPushRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: {
    db: Kysely<DB>;
    env: Env;
    clock: Clock;
    limiter: InMemoryRateLimiter;
    push: PushSender;
    logger: Logger;
  },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const configRoute = createRoute({
    method: "get",
    path: "/api/v1/push/config",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "Web Push configuration and user subscription count",
        content: { "application/json": { schema: PushConfigResponseSchema } },
      },
    },
  });

  app.openapi(configRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const row = await deps.db
      .selectFrom("push_subscriptions")
      .select(sql<string>`count(*)`.as("c"))
      .where("user_id", "=", userId)
      .executeTakeFirst();
    return c.json(
      {
        enabled: deps.push.isEnabled(),
        public_key: deps.push.getPublicKey(),
        subscribed_count: Number(row?.c ?? 0),
      },
      200,
    );
  });

  const subscribeRoute = createRoute({
    method: "post",
    path: "/api/v1/push/subscribe",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: PushSubscribeRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Push subscription saved",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      503: {
        description: "Web Push not configured on server",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(subscribeRoute, async (c) => {
    if (!deps.push.isEnabled()) {
      throw new AppError(503, "unavailable", "Web Push is not configured on this server.");
    }
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const ua = (c.req.header("user-agent") ?? "").slice(0, 300);

    await deps.db
      .insertInto("push_subscriptions")
      .values({
        user_id: userId,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        user_agent: ua,
        created_at: deps.clock.now(),
      })
      .onConflict((oc) =>
        oc.columns(["user_id", "endpoint"]).doUpdateSet({
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
          user_agent: ua,
        }),
      )
      .execute();

    return c.json({ ok: true as const }, 200);
  });

  const unsubscribeRoute = createRoute({
    method: "delete",
    path: "/api/v1/push/subscribe",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: PushUnsubscribeRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Push subscription removed",
        content: { "application/json": { schema: OkResponseSchema } },
      },
    },
  });

  app.openapi(unsubscribeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    await deps.db
      .deleteFrom("push_subscriptions")
      .where("user_id", "=", userId)
      .where("endpoint", "=", body.endpoint)
      .execute();
    return c.json({ ok: true as const }, 200);
  });

  const testRoute = createRoute({
    method: "post",
    path: "/api/v1/push/test",
    tags: ["Notifications"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "Test push notification sent",
        content: {
          "application/json": {
            schema: z.object({ sent: z.number().int(), removed: z.number().int() }),
          },
        },
      },
      400: { description: "No subscriptions", content: { "application/json": { schema: ErrorResponseSchema } } },
      503: { description: "Push disabled", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(testRoute, async (c) => {
    if (!deps.push.isEnabled()) {
      throw new AppError(503, "unavailable", "Web Push is not configured on this server.");
    }
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    deps.limiter.enforce(`push:test:${userId}`, 10, 60_000);
    const res = await sendPushToUser(
      deps.db,
      deps.push,
      deps.logger,
      userId,
      {
        title: "JobTrail",
        body: "Browser push notifications are active.",
        url: "/settings",
      },
      deps.clock.now(),
    );
    if (res.sent === 0 && res.removed === 0) {
      throw new AppError(400, "validation_failed", "No active browser subscription found.");
    }
    return c.json(res, 200);
  });
}
