import crypto from "node:crypto";
import type { UserProfile } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import { isBreachedPassword } from "./breached-passwords.js";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessJwt } from "./jwt.js";
import {
  argon2ParamsFromEnv,
  generateOpaqueToken,
  hashPassword,
  sha256Buffer,
  verifyPassword,
} from "./password.js";
import * as repo from "./repo.js";

export const REFRESH_COOKIE_NAME = "jt_refresh";
export const REFRESH_TTL_DAYS = 30;

// Precomputed dummy argon2id hash used when email is not found so timing matches a real verify.
const DUMMY_ARGON2_HASH =
  "$argon2id$v=19$m=16384,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function toUserProfile(
  row: repo.UserAuthRow,
  telegramLinked = false,
): UserProfile {
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    timezone: row.timezone,
    followup_after_days: row.followup_after_days,
    stale_after_days: row.stale_after_days,
    digest_hour: row.digest_hour,
    digest_enabled: row.digest_enabled,
    telegram_linked: telegramLinked,
    auth_provider: row.external_auth_id && !row.password_hash ? "neon" : "local",
    created_at: row.created_at.toISOString(),
  };
}

export interface AuthContext {
  db: Kysely<DB>;
  env: Env;
  clock: Clock;
}

export async function registerUser(
  ctx: AuthContext,
  input: {
    email: string;
    password: string;
    display_name?: string;
    timezone?: string;
    userAgent: string;
  },
) {
  if (!ctx.env.ALLOW_SIGNUP) {
    throw new AppError(403, "signup_disabled", "Registration is disabled.");
  }

  if (isBreachedPassword(input.password)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { password: "This password is too common or breached. Choose another." },
    });
  }

  const timezone = input.timezone || "Asia/Dhaka";
  if (!isValidIanaTimezone(timezone)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { timezone: "Must be a valid IANA timezone" },
    });
  }

  const existing = await repo.findUserByEmailForAuth(ctx.db, input.email);
  if (existing) {
    throw new AppError(409, "conflict", "An account with this email already exists.");
  }

  const passwordHash = await hashPassword(input.password, argon2ParamsFromEnv(ctx.env));
  const user = await repo.createUserRow(ctx.db, {
    email: input.email,
    passwordHash,
    displayName: input.display_name ?? "",
    timezone,
  });

  return issueSession(ctx, user, input.userAgent);
}

export async function loginUser(
  ctx: AuthContext,
  input: { email: string; password: string; userAgent: string },
) {
  const now = ctx.clock.now();
  const user = await repo.findUserByEmailForAuth(ctx.db, input.email);

  if (!user || !user.password_hash) {
    await verifyPassword(input.password, DUMMY_ARGON2_HASH);
    throw new AppError(401, "unauthorized", "Invalid email or password.");
  }

  if (user.locked_until && user.locked_until.getTime() > now.getTime()) {
    const retryAfter = Math.max(
      1,
      Math.ceil((user.locked_until.getTime() - now.getTime()) / 1000),
    );
    throw new AppError(429, "rate_limited", "Too many failed login attempts. Try again later.", {
      retryAfter,
    });
  }

  const valid = await verifyPassword(input.password, user.password_hash);
  if (!valid) {
    await repo.recordFailedLogin(ctx.db, user.id, now);
    throw new AppError(401, "unauthorized", "Invalid email or password.");
  }

  if (user.failed_logins > 0 || user.locked_until) {
    await repo.resetFailedLogins(ctx.db, user.id);
  }

  return issueSession(ctx, user, input.userAgent);
}

async function issueSession(ctx: AuthContext, user: repo.UserAuthRow, userAgent: string) {
  const now = ctx.clock.now();
  const rawRefresh = generateOpaqueToken();
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  await repo.insertRefreshToken(ctx.db, {
    userId: user.id,
    familyId,
    tokenHash: sha256Buffer(rawRefresh),
    expiresAt,
    userAgent,
  });

  const accessToken = await signAccessJwt(user.id, ctx.env, ctx.clock);
  const tgLinked = await repo.isTelegramLinked(ctx.db, user.id);

  return {
    access_token: accessToken,
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    user: toUserProfile(user, tgLinked),
    refreshToken: rawRefresh,
    refreshExpiresAt: expiresAt,
  };
}

export async function refreshSession(
  ctx: AuthContext,
  input: { rawRefreshToken: string; userAgent: string },
) {
  const now = ctx.clock.now();
  const tokenHash = sha256Buffer(input.rawRefreshToken);
  const existing = await repo.findRefreshTokenByHash(ctx.db, tokenHash);

  if (!existing) {
    throw new AppError(401, "unauthorized", "Invalid refresh token.");
  }

  // Reuse detection: if token was already revoked/rotated, revoke entire family!
  if (existing.revoked_at !== null || existing.replaced_by !== null) {
    await repo.revokeRefreshFamily(ctx.db, existing.family_id, now);
    throw new AppError(401, "unauthorized", "Refresh token reuse detected. Session revoked.");
  }

  if (existing.expires_at.getTime() <= now.getTime()) {
    throw new AppError(401, "token_expired", "Refresh token expired.");
  }

  const user = await repo.findUserByIdForAuth(ctx.db, existing.user_id);
  if (!user) {
    throw new AppError(401, "unauthorized", "User not found.");
  }

  const newRawRefresh = generateOpaqueToken();
  const newId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  await withTransaction(ctx.db, async (trx) => {
    await repo.insertRefreshToken(trx, {
      id: newId,
      userId: user.id,
      familyId: existing.family_id,
      tokenHash: sha256Buffer(newRawRefresh),
      expiresAt,
      userAgent: input.userAgent,
    });
    await repo.markRefreshTokenReplaced(trx, existing.id, newId, now);
  });

  const accessToken = await signAccessJwt(user.id, ctx.env, ctx.clock);
  const tgLinked = await repo.isTelegramLinked(ctx.db, user.id);

  return {
    access_token: accessToken,
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    user: toUserProfile(user, tgLinked),
    refreshToken: newRawRefresh,
    refreshExpiresAt: expiresAt,
  };
}

export async function logoutSession(ctx: AuthContext, rawRefreshToken?: string): Promise<void> {
  if (!rawRefreshToken) return;
  const existing = await repo.findRefreshTokenByHash(ctx.db, sha256Buffer(rawRefreshToken));
  if (existing && !existing.revoked_at) {
    await repo.revokeRefreshTokenById(ctx.db, existing.id, ctx.clock.now());
  }
}

export async function logoutAllSessions(ctx: AuthContext, userId: string): Promise<void> {
  await repo.revokeAllUserRefreshTokens(ctx.db, userId, ctx.clock.now());
}

export async function listUserApiTokens(ctx: AuthContext, userId: string) {
  const rows = await repo.listApiTokens(ctx.db, userId);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    scopes: r.scopes,
    last_used_at: r.last_used_at ? r.last_used_at.toISOString() : null,
    expires_at: r.expires_at ? r.expires_at.toISOString() : null,
    created_at: r.created_at.toISOString(),
  }));
}

export async function createUserApiToken(
  ctx: AuthContext,
  userId: string,
  input: { name: string; scopes: string[]; expires_in_days?: number | null },
) {
  const now = ctx.clock.now();
  const rawToken = generateOpaqueToken("jt_");
  const expiresAt =
    input.expires_in_days != null
      ? new Date(now.getTime() + input.expires_in_days * 24 * 60 * 60 * 1000)
      : null;

  const row = await repo.createApiTokenRow(ctx.db, {
    userId,
    name: input.name,
    tokenHash: sha256Buffer(rawToken),
    scopes: input.scopes,
    expiresAt,
  });

  return {
    id: row.id,
    name: row.name,
    scopes: row.scopes,
    last_used_at: row.last_used_at ? row.last_used_at.toISOString() : null,
    expires_at: row.expires_at ? row.expires_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
    token: rawToken,
  };
}

export async function revokeUserApiToken(
  ctx: AuthContext,
  userId: string,
  tokenId: string,
): Promise<void> {
  const revoked = await repo.revokeApiTokenRow(ctx.db, userId, tokenId, ctx.clock.now());
  if (!revoked) {
    throw new AppError(404, "not_found", "API token not found.");
  }
}
