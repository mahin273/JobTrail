import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { CronTickResponseSchema, ErrorResponseSchema } from "@jobtrail/contracts";
import { sql } from "kysely";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { Logger } from "../../logger/logger.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import { constantTimeEqualString } from "../auth/password.js";
import type { TelegramSender } from "../telegram/sender.js";
import type { PushSender } from "../push/sender.js";
import { runTick } from "./tick.js";

function assertCronSecret(provided: string | undefined, expected: string) {
  if (!provided || !constantTimeEqualString(provided, expected)) {
    throw new AppError(403, "forbidden", "Invalid cron secret.");
  }
}

export function registerCronRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: {
    db: Kysely<DB>;
    env: Env;
    clock: Clock;
    limiter: InMemoryRateLimiter;
    telegram: TelegramSender;
    push?: PushSender;
    logger: Logger;
  },
) {
  const tickRoute = createRoute({
    method: "post",
    path: "/api/v1/internal/cron/tick",
    tags: ["Internal"],
    responses: {
      200: {
        description: "Tick completed",
        content: { "application/json": { schema: CronTickResponseSchema } },
      },
      403: { description: "Forbidden", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(tickRoute, async (c) => {
    deps.limiter.enforce("cron:tick", 60, 60_000);
    assertCronSecret(c.req.header("X-Cron-Secret"), deps.env.CRON_SECRET);
    const result = await runTick({
      db: deps.db,
      clock: deps.clock,
      telegram: deps.telegram,
      push: deps.push,
      logger: deps.logger,
    });
    return c.json(result, 200);
  });

  const statsRoute = createRoute({
    method: "get",
    path: "/api/v1/internal/stats",
    tags: ["Internal"],
    responses: {
      200: {
        description: "Lightweight system metrics",
        content: {
          "application/json": {
            schema: z.object({
              users: z.number().int(),
              applications: z.number().int(),
              open_reminders: z.number().int(),
              pending_dispatch: z.number().int(),
            }),
          },
        },
      },
      403: { description: "Forbidden", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(statsRoute, async (c) => {
    assertCronSecret(c.req.header("X-Cron-Secret"), deps.env.CRON_SECRET);
    const [uRow, aRow, openRow, pendingRow] = await Promise.all([
      deps.db.selectFrom("users").select(sql<string>`count(*)`.as("c")).executeTakeFirst(),
      deps.db.selectFrom("applications").select(sql<string>`count(*)`.as("c")).executeTakeFirst(),
      deps.db
        .selectFrom("reminders")
        .select(sql<string>`count(*)`.as("c"))
        .where("done_at", "is", null)
        .executeTakeFirst(),
      deps.db
        .selectFrom("reminders")
        .select(sql<string>`count(*)`.as("c"))
        .where("done_at", "is", null)
        .where("dispatched_at", "is", null)
        .executeTakeFirst(),
    ]);
    return c.json(
      {
        users: Number(uRow?.c ?? 0),
        applications: Number(aRow?.c ?? 0),
        open_reminders: Number(openRow?.c ?? 0),
        pending_dispatch: Number(pendingRow?.c ?? 0),
      },
      200,
    );
  });
}
