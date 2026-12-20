import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { ErrorResponseSchema, HealthResponseSchema } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import { sql } from "kysely";
import { createRequire } from "node:module";
import type { Clock } from "./clock/clock.js";
import { systemClock } from "./clock/clock.js";
import type { Env } from "./config/env.js";
import type { DB } from "./db/types.js";
import { formatErrorEnvelope } from "./http/errors.js";
import {
  type AppVariables,
  createBodyLimitMiddleware,
  createErrorHandler,
  requestIdMiddleware,
  requestLoggerMiddleware,
  requestTimeoutMiddleware,
  securityHeadersMiddleware,
} from "./http/middleware.js";
import { createLogger, type Logger } from "./logger/logger.js";
import { registerAnalyticsRoutes } from "./modules/analytics/routes.js";
import { registerApplicationRoutes } from "./modules/applications/routes.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { registerCalendarRoutes } from "./modules/calendar/routes.js";
import { registerCaptureRoutes } from "./modules/capture/routes.js";
import { registerCompanyRoutes } from "./modules/companies/routes.js";
import { registerContactRoutes } from "./modules/contacts/routes.js";
import { registerCronRoutes } from "./modules/cron/routes.js";
import { registerDocumentRoutes } from "./modules/documents/routes.js";
import {
  createS3DocumentStorage,
  type DocumentStorage,
} from "./modules/documents/storage.js";
import { registerImportExportRoutes } from "./modules/importexport/routes.js";
import { registerInterviewRoutes } from "./modules/interviews/routes.js";
import { registerNotificationRoutes } from "./modules/notifications/routes.js";
import { registerPushRoutes } from "./modules/push/routes.js";
import { createWebPushSender, type PushSender } from "./modules/push/sender.js";
import { registerReminderRoutes } from "./modules/reminders/routes.js";
import { registerTagRoutes } from "./modules/tags/routes.js";
import { registerTelegramRoutes } from "./modules/telegram/routes.js";
import { createHttpTelegramSender, type TelegramSender } from "./modules/telegram/sender.js";
import { registerUserRoutes } from "./modules/users/routes.js";
import { InMemoryRateLimiter } from "./ratelimit/limiter.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

export interface AppDeps {
  db: Kysely<DB>;
  env: Env;
  clock?: Clock;
  logger?: Logger;
  limiter?: InMemoryRateLimiter;
  telegram?: TelegramSender;
  push?: PushSender;
  documentStorage?: DocumentStorage;
}

export function createApp(deps: AppDeps) {
  const logger = deps.logger ?? createLogger(deps.env.LOG_LEVEL);
  const clock = deps.clock ?? systemClock;
  const limiter = deps.limiter ?? new InMemoryRateLimiter(clock);
  const telegram = deps.telegram ?? createHttpTelegramSender(deps.env.TELEGRAM_BOT_TOKEN);
  const push = deps.push ?? createWebPushSender(deps.env);
  const documentStorage = deps.documentStorage ?? createS3DocumentStorage(deps.env, logger);

  const app = new OpenAPIHono<{ Variables: AppVariables }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const fields: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const key = issue.path.join(".") || "_root";
          if (!fields[key]) fields[key] = issue.message;
        }
        return c.json(
          formatErrorEnvelope(
            "validation_failed",
            "One or more fields are invalid.",
            c.get("requestId") ?? "unknown",
            fields,
          ),
          400,
        );
      }
      return undefined;
    },
  });

  app.use("*", requestIdMiddleware());
  app.use("*", securityHeadersMiddleware(deps.env.APP_ENV === "prod"));
  app.use("*", requestLoggerMiddleware(logger));
  app.use("*", createBodyLimitMiddleware());
  app.use("*", requestTimeoutMiddleware(10_000));

  app.onError(createErrorHandler(logger));
  app.notFound((c) => {
    return c.json(
      formatErrorEnvelope(
        "not_found",
        "Route not found.",
        c.get("requestId") ?? "unknown",
      ),
      404,
    );
  });

  const registerHealthRoutes = (prefix: string) => {
    const healthRoute = createRoute({
      method: "get",
      path: `${prefix}/healthz`,
      tags: ["Operational"],
      responses: {
        200: {
          description: "Service is alive",
          content: { "application/json": { schema: HealthResponseSchema } },
        },
      },
    });

    app.openapi(healthRoute, (c) => {
      return c.json(
        {
          status: "ok" as const,
          version: pkg.version,
          commit: deps.env.COMMIT_SHA,
        },
        200,
      );
    });

    const readyRoute = createRoute({
      method: "get",
      path: `${prefix}/readyz`,
      tags: ["Operational"],
      responses: {
        200: {
          description: "Service and database are ready",
          content: { "application/json": { schema: HealthResponseSchema } },
        },
        503: {
          description: "Database unavailable",
          content: { "application/json": { schema: ErrorResponseSchema } },
        },
      },
    });

    app.openapi(readyRoute, async (c) => {
      try {
        await Promise.race([
          sql`SELECT 1`.execute(deps.db),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("DB readiness timeout")), 2000),
          ),
        ]);
        return c.json(
          {
            status: "ready" as const,
            version: pkg.version,
            commit: deps.env.COMMIT_SHA,
          },
          200,
        );
      } catch {
        return c.json(
          formatErrorEnvelope(
            "unavailable",
            "Database is unreachable or waking up.",
            c.get("requestId") ?? "unknown",
          ),
          503,
        );
      }
    });
  };

  registerHealthRoutes("");
  registerHealthRoutes("/api/v1");

  registerAuthRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerUserRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerCompanyRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerContactRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerDocumentRoutes(app, {
    db: deps.db,
    env: deps.env,
    clock,
    limiter,
    logger,
    documentStorage,
  });
  registerTagRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerApplicationRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerInterviewRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerReminderRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerNotificationRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerPushRoutes(app, { db: deps.db, env: deps.env, clock, limiter, push, logger });
  registerCalendarRoutes(app, { db: deps.db, env: deps.env, clock });
  registerTelegramRoutes(app, { db: deps.db, env: deps.env, clock, limiter, telegram });
  registerCronRoutes(app, { db: deps.db, env: deps.env, clock, limiter, telegram, push, logger });
  registerAnalyticsRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerCaptureRoutes(app, { db: deps.db, env: deps.env, clock, limiter });
  registerImportExportRoutes(app, { db: deps.db, env: deps.env, clock, limiter });

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "JobTrail API",
      version: pkg.version,
      description: "Personal job-application tracking platform API.",
    },
  });

  return app;
}
