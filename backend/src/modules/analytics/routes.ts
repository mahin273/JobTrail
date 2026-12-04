import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  AnalyticsFunnelResponseSchema,
  AnalyticsResumesResponseSchema,
  AnalyticsSourcesResponseSchema,
  AnalyticsSummaryResponseSchema,
  AnalyticsTimeseriesResponseSchema,
  IsoDateSchema,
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

const RangeQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
});

export function registerAnalyticsRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const summaryRoute = createRoute({
    method: "get",
    path: "/api/v1/analytics/summary",
    tags: ["Analytics"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { query: RangeQuerySchema },
    responses: {
      200: {
        description: "Analytics summary metrics",
        content: { "application/json": { schema: AnalyticsSummaryResponseSchema } },
      },
    },
  });

  app.openapi(summaryRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { from, to } = c.req.valid("query");
    const res = await service.getAnalyticsSummary(deps.db, deps.clock, userId, from, to);
    return c.json(res, 200);
  });

  const funnelRoute = createRoute({
    method: "get",
    path: "/api/v1/analytics/funnel",
    tags: ["Analytics"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { query: RangeQuerySchema },
    responses: {
      200: {
        description: "Ever-reached stage funnel",
        content: { "application/json": { schema: AnalyticsFunnelResponseSchema } },
      },
    },
  });

  app.openapi(funnelRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { from, to } = c.req.valid("query");
    const items = await service.getAnalyticsFunnel(deps.db, deps.clock, userId, from, to);
    return c.json({ items }, 200);
  });

  const timeseriesRoute = createRoute({
    method: "get",
    path: "/api/v1/analytics/timeseries",
    tags: ["Analytics"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: RangeQuerySchema.extend({
        bucket: z.enum(["week"]).default("week"),
      }),
    },
    responses: {
      200: {
        description: "Weekly applications and responses",
        content: { "application/json": { schema: AnalyticsTimeseriesResponseSchema } },
      },
    },
  });

  app.openapi(timeseriesRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { from, to } = c.req.valid("query");
    const items = await service.getAnalyticsTimeseries(deps.db, deps.clock, userId, from, to);
    return c.json({ items }, 200);
  });

  const sourcesRoute = createRoute({
    method: "get",
    path: "/api/v1/analytics/sources",
    tags: ["Analytics"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { query: RangeQuerySchema },
    responses: {
      200: {
        description: "Per-source effectiveness",
        content: { "application/json": { schema: AnalyticsSourcesResponseSchema } },
      },
    },
  });

  app.openapi(sourcesRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { from, to } = c.req.valid("query");
    const items = await service.getAnalyticsSources(deps.db, deps.clock, userId, from, to);
    return c.json({ items }, 200);
  });

  const resumesRoute = createRoute({
    method: "get",
    path: "/api/v1/analytics/resumes",
    tags: ["Analytics"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { query: RangeQuerySchema },
    responses: {
      200: {
        description: "Per-resume effectiveness",
        content: { "application/json": { schema: AnalyticsResumesResponseSchema } },
      },
    },
  });

  app.openapi(resumesRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { from, to } = c.req.valid("query");
    const items = await service.getAnalyticsResumes(deps.db, deps.clock, userId, from, to);
    return c.json({ items }, 200);
  });
}
