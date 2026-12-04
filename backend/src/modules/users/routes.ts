import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  CalendarRotateResponseSchema,
  ChangePasswordRequestSchema,
  DeleteAccountRequestSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  UpdateMeRequestSchema,
  UsageResponseSchema,
  UserProfileSchema,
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

export function registerUserRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const ctx: service.UsersContext = { db: deps.db, env: deps.env, clock: deps.clock };
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const getMeRoute = createRoute({
    method: "get",
    path: "/api/v1/me",
    tags: ["Account"],
    middleware: [authMiddleware] as const,
    responses: {
      200: {
        description: "Current user profile",
        content: { "application/json": { schema: UserProfileSchema } },
      },
    },
  });

  app.openapi(getMeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const profile = await service.getMe(ctx, userId);
    return c.json(profile, 200);
  });

  const patchMeRoute = createRoute({
    method: "patch",
    path: "/api/v1/me",
    tags: ["Account"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: UpdateMeRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated user profile",
        content: { "application/json": { schema: UserProfileSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchMeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const profile = await service.updateMe(ctx, userId, body);
    return c.json(profile, 200);
  });

  const deleteMeRoute = createRoute({
    method: "delete",
    path: "/api/v1/me",
    tags: ["Account"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: DeleteAccountRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Account deleted",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      400: { description: "Confirmation email mismatch", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteMeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    await service.deleteMe(ctx, userId, body.confirm_email);
    return c.json({ ok: true as const }, 200);
  });

  const passwordRoute = createRoute({
    method: "post",
    path: "/api/v1/me/password",
    tags: ["Account"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: ChangePasswordRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Password changed and sessions revoked",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
      401: { description: "Current password wrong", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(passwordRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    await service.changePassword(ctx, userId, body);
    return c.json({ ok: true as const }, 200);
  });

  const usageRoute = createRoute({
    method: "get",
    path: "/api/v1/me/usage",
    tags: ["Account"],
    middleware: [authMiddleware] as const,
    responses: {
      200: {
        description: "Row counts and storage estimate",
        content: { "application/json": { schema: UsageResponseSchema } },
      },
    },
  });

  app.openapi(usageRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const usage = await service.getUsage(ctx, userId);
    return c.json(usage, 200);
  });

  const rotateCalendarRoute = createRoute({
    method: "post",
    path: "/api/v1/me/calendar-token/rotate",
    tags: ["Account"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "New ICS calendar URL",
        content: { "application/json": { schema: CalendarRotateResponseSchema } },
      },
    },
  });

  app.openapi(rotateCalendarRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const res = await service.rotateCalendarToken(ctx, userId);
    return c.json(res, 200);
  });
}
