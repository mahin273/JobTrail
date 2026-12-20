import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ApplicationDetailSchema,
  CaptureApplicationRequestSchema,
  DuplicateCheckResponseSchema,
  ErrorResponseSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireScope,
} from "../../http/auth-middleware.js";
import { formatErrorEnvelope } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import { findDuplicateApplications } from "../applications/dedupe.js";
import { createApplication } from "../applications/service.js";

export function registerCaptureRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const captureScope = requireScope("capture");

  const checkRoute = createRoute({
    method: "get",
    path: "/api/v1/capture/check",
    tags: ["Capture"],
    middleware: [authMiddleware, captureScope] as const,
    request: {
      query: z.object({
        job_url: z.string().trim().max(2048).optional(),
        company: z.string().trim().max(200).optional(),
        title: z.string().trim().max(200).optional(),
      }),
    },
    responses: {
      200: {
        description: "Potential duplicate applications for capture",
        content: { "application/json": { schema: DuplicateCheckResponseSchema } },
      },
    },
  });

  app.openapi(checkRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const matches = await findDuplicateApplications(deps.db, userId, query);
    return c.json({ matches }, 200);
  });

  const captureRoute = createRoute({
    method: "post",
    path: "/api/v1/capture",
    tags: ["Capture"],
    middleware: [authMiddleware, captureScope] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CaptureApplicationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Captured application",
        content: { "application/json": { schema: ApplicationDetailSchema } },
      },
      409: {
        description: "Duplicate URL already tracked (unless force=true)",
        content: {
          "application/json": {
            schema: ErrorResponseSchema.extend({
              existing_id: z.string().uuid().optional(),
            }),
          },
        },
      },
    },
  });

  app.openapi(captureRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { force, html_snippet: _ignored, ...appInput } = c.req.valid("json");

    if (!force && appInput.job_url) {
      const dups = await findDuplicateApplications(deps.db, userId, {
        job_url: appInput.job_url,
      });
      const sameUrl = dups.find((d) => d.reason === "same_url");
      if (sameUrl) {
        const reqId = c.get("requestId") ?? "unknown";
        return c.json(
          {
            ...formatErrorEnvelope(
              "duplicate_application",
              "This job URL is already tracked.",
              reqId,
              { existing_id: sameUrl.id },
            ),
            existing_id: sameUrl.id,
          },
          409,
        );
      }
    }

    const created = await createApplication(
      { db: deps.db, clock: deps.clock },
      userId,
      appInput,
    );
    return c.json(created, 201);
  });
}
