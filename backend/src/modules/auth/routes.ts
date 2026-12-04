import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ApiTokenListResponseSchema,
  AuthConfigResponseSchema,
  AuthTokenResponseSchema,
  CreateApiTokenRequestSchema,
  CreateApiTokenResponseSchema,
  ErrorResponseSchema,
  LoginRequestSchema,
  OkResponseSchema,
  RegisterRequestSchema,
  UuidSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  getClientIp,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import * as service from "./service.js";

function setRefreshCookie(c: Context, token: string, expiresAt: Date, secure: boolean) {
  setCookie(c, service.REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/api/v1/auth",
    expires: expiresAt,
  });
}

function clearRefreshCookie(c: Context, secure: boolean) {
  deleteCookie(c, service.REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/api/v1/auth",
  });
}

function assertCsrfHeader(c: Context) {
  if (c.req.header("X-Requested-With") !== "jobtrail") {
    throw new AppError(403, "forbidden", "Missing required CSRF header.");
  }
}

export function registerAuthRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const ctx: service.AuthContext = { db: deps.db, env: deps.env, clock: deps.clock };
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const configRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/config",
    tags: ["Auth"],
    responses: {
      200: {
        description: "Public authentication capabilities",
        content: { "application/json": { schema: AuthConfigResponseSchema } },
      },
    },
  });

  app.openapi(configRoute, async (c) => {
    return c.json(
      {
        allow_signup: deps.env.ALLOW_SIGNUP,
        neon_auth_enabled: Boolean(deps.env.NEON_AUTH_JWKS_URL),
        neon_auth_url: deps.env.NEON_AUTH_BASE_URL || null,
      },
      200,
    );
  });

  const registerRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/register",
    tags: ["Auth"],
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: RegisterRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Account created",
        content: { "application/json": { schema: AuthTokenResponseSchema } },
      },
      400: { description: "Validation failed", content: { "application/json": { schema: ErrorResponseSchema } } },
      403: { description: "Signup disabled", content: { "application/json": { schema: ErrorResponseSchema } } },
      409: { description: "Email already exists", content: { "application/json": { schema: ErrorResponseSchema } } },
      429: { description: "Rate limited", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(registerRoute, async (c) => {
    const ip = getClientIp(c);
    deps.limiter.enforce(`register:${ip}`, 5, 60 * 60 * 1000);
    const body = c.req.valid("json");
    const session = await service.registerUser(ctx, {
      ...body,
      userAgent: c.req.header("user-agent") ?? "",
    });
    setRefreshCookie(c, session.refreshToken, session.refreshExpiresAt, deps.env.COOKIE_SECURE);
    return c.json(
      {
        access_token: session.access_token,
        expires_in: session.expires_in,
        user: session.user,
      },
      201,
    );
  });

  const loginRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/login",
    tags: ["Auth"],
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: LoginRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Logged in",
        content: { "application/json": { schema: AuthTokenResponseSchema } },
      },
      401: { description: "Invalid credentials", content: { "application/json": { schema: ErrorResponseSchema } } },
      429: { description: "Rate limited", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(loginRoute, async (c) => {
    const ip = getClientIp(c);
    const body = c.req.valid("json");
    deps.limiter.enforce(`login:ip_email:${ip}:${body.email}`, 5, 60_000);
    deps.limiter.enforce(`login:email:${body.email}`, 20, 60 * 60 * 1000);

    const session = await service.loginUser(ctx, {
      email: body.email,
      password: body.password,
      userAgent: c.req.header("user-agent") ?? "",
    });
    setRefreshCookie(c, session.refreshToken, session.refreshExpiresAt, deps.env.COOKIE_SECURE);
    return c.json(
      {
        access_token: session.access_token,
        expires_in: session.expires_in,
        user: session.user,
      },
      200,
    );
  });

  const refreshRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/refresh",
    tags: ["Auth"],
    responses: {
      200: {
        description: "Token rotated",
        content: { "application/json": { schema: AuthTokenResponseSchema } },
      },
      401: { description: "Invalid or expired refresh token", content: { "application/json": { schema: ErrorResponseSchema } } },
      403: { description: "Missing CSRF header", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(refreshRoute, async (c) => {
    assertCsrfHeader(c);
    const rawRefresh = getCookie(c, service.REFRESH_COOKIE_NAME);
    if (!rawRefresh) {
      throw new AppError(401, "unauthorized", "Missing refresh token.");
    }
    try {
      const session = await service.refreshSession(ctx, {
        rawRefreshToken: rawRefresh,
        userAgent: c.req.header("user-agent") ?? "",
      });
      setRefreshCookie(c, session.refreshToken, session.refreshExpiresAt, deps.env.COOKIE_SECURE);
      return c.json(
        {
          access_token: session.access_token,
          expires_in: session.expires_in,
          user: session.user,
        },
        200,
      );
    } catch (err) {
      clearRefreshCookie(c, deps.env.COOKIE_SECURE);
      throw err;
    }
  });

  const logoutRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/logout",
    tags: ["Auth"],
    responses: {
      200: {
        description: "Logged out",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      403: { description: "Missing CSRF header", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(logoutRoute, async (c) => {
    assertCsrfHeader(c);
    const rawRefresh = getCookie(c, service.REFRESH_COOKIE_NAME);
    await service.logoutSession(ctx, rawRefresh);
    clearRefreshCookie(c, deps.env.COOKIE_SECURE);
    return c.json({ ok: true as const }, 200);
  });

  const logoutAllRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/logout-all",
    tags: ["Auth"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "All sessions revoked",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      401: { description: "Unauthorized", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(logoutAllRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    await service.logoutAllSessions(ctx, userId);
    clearRefreshCookie(c, deps.env.COOKIE_SECURE);
    return c.json({ ok: true as const }, 200);
  });

  // ───────── Personal Access Tokens ─────────
  const listTokensRoute = createRoute({
    method: "get",
    path: "/api/v1/tokens",
    tags: ["Tokens"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "List personal access tokens",
        content: { "application/json": { schema: ApiTokenListResponseSchema } },
      },
    },
  });

  app.openapi(listTokensRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const items = await service.listUserApiTokens(ctx, userId);
    return c.json({ items }, 200);
  });

  const createTokenRoute = createRoute({
    method: "post",
    path: "/api/v1/tokens",
    tags: ["Tokens"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateApiTokenRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created personal access token (secret shown once)",
        content: { "application/json": { schema: CreateApiTokenResponseSchema } },
      },
    },
  });

  app.openapi(createTokenRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const created = await service.createUserApiToken(ctx, userId, body);
    return c.json(created, 201);
  });

  const deleteTokenRoute = createRoute({
    method: "delete",
    path: "/api/v1/tokens/{id}",
    tags: ["Tokens"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
    },
    responses: {
      200: {
        description: "Token revoked",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteTokenRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    await service.revokeUserApiToken(ctx, userId, id);
    return c.json({ ok: true as const }, 200);
  });
}
