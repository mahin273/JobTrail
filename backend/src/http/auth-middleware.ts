import type { Context, MiddlewareHandler } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../clock/clock.js";
import type { Env } from "../config/env.js";
import type { DB } from "../db/types.js";
import { verifyAccessJwt } from "../modules/auth/jwt.js";
import { tryDecodeJwtAlg, verifyNeonAccessJwt } from "../modules/auth/neon-jwt.js";
import { sha256Buffer } from "../modules/auth/password.js";
import * as authRepo from "../modules/auth/repo.js";
import type { InMemoryRateLimiter } from "../ratelimit/limiter.js";
import { AppError } from "./errors.js";
import type { AppVariables } from "./middleware.js";

export type AuthVariables = AppVariables & {
  userId: string;
  authType: "jwt" | "pat";
  tokenScopes: string[];
  tokenId?: string;
};

export function getClientIp(c: Context): string {
  const fwd = c.req.header("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return c.req.header("x-real-ip") ?? "127.0.0.1";
}

export function createAuthMiddleware(deps: {
  db: Kysely<DB>;
  env: Env;
  clock: Clock;
  limiter: InMemoryRateLimiter;
}): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    const authHeader = c.req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError(401, "unauthorized", "Authentication required.");
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppError(401, "unauthorized", "Authentication required.");
    }

    if (token.startsWith("jt_")) {
      const pat = await authRepo.findActiveApiTokenByHash(
        deps.db,
        sha256Buffer(token),
        deps.clock.now(),
      );
      if (!pat) {
        throw new AppError(401, "unauthorized", "Invalid or expired personal access token.");
      }
      deps.limiter.enforce(`pat:${pat.id}`, 60, 60_000);
      await authRepo.touchApiTokenLastUsed(deps.db, pat.id, deps.clock.now());
      c.set("userId", pat.user_id);
      c.set("authType", "pat");
      c.set("tokenScopes", pat.scopes);
      c.set("tokenId", pat.id);
      await next();
      return;
    }

    const alg = tryDecodeJwtAlg(token);
    if (deps.env.NEON_AUTH_JWKS_URL && alg && alg !== "HS256") {
      const neonVerified = await verifyNeonAccessJwt(token, deps.env, deps.clock);
      if (!neonVerified.ok) {
        if (neonVerified.unverified) {
          throw new AppError(403, "forbidden", "Please verify your email address before continuing.");
        }
        throw new AppError(
          401,
          neonVerified.expired ? "token_expired" : "unauthorized",
          neonVerified.expired ? "Access token expired." : "Invalid access token.",
        );
      }

      const user = await authRepo.findOrProvisionNeonUser(deps.db, {
        externalAuthId: neonVerified.externalAuthId,
        email: neonVerified.email,
        displayName: neonVerified.displayName,
      });
      deps.limiter.enforce(`user:${user.id}`, 300, 60_000);
      c.set("userId", user.id);
      c.set("authType", "jwt");
      c.set("tokenScopes", ["*"]);
      await next();
      return;
    }

    const verified = await verifyAccessJwt(token, deps.env, deps.clock);
    if (!verified.ok) {
      throw new AppError(
        401,
        verified.expired ? "token_expired" : "unauthorized",
        verified.expired ? "Access token expired." : "Invalid access token.",
      );
    }

    deps.limiter.enforce(`user:${verified.userId}`, 300, 60_000);
    c.set("userId", verified.userId);
    c.set("authType", "jwt");
    c.set("tokenScopes", ["*"]);
    await next();
  };
}

export function requireScope(scope: string): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    const authType = c.get("authType");
    if (authType === "jwt") {
      await next();
      return;
    }
    const scopes = c.get("tokenScopes") ?? [];
    if (!scopes.includes(scope)) {
      throw new AppError(403, "scope_missing", `Token lacks required scope '${scope}'.`);
    }
    await next();
  };
}

export function requireJwtOnly(): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    if (c.get("authType") !== "jwt") {
      throw new AppError(403, "scope_missing", "Personal access tokens cannot access this route.");
    }
    await next();
  };
}
