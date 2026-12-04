import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import { isBreachedPassword } from "../auth/breached-passwords.js";
import {
  argon2ParamsFromEnv,
  generateOpaqueToken,
  hashPassword,
  sha256Buffer,
  verifyPassword,
} from "../auth/password.js";
import * as authRepo from "../auth/repo.js";
import { isValidIanaTimezone, toUserProfile } from "../auth/service.js";
import * as repo from "./repo.js";

const FREE_STORAGE_LIMIT_BYTES = 1_073_741_824; // 1 GiB Neon free tier reference

export interface UsersContext {
  db: Kysely<DB>;
  env: Env;
  clock: Clock;
}

export async function getMe(ctx: UsersContext, userId: string) {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");
  const tgLinked = await authRepo.isTelegramLinked(ctx.db, userId);
  return toUserProfile(user, tgLinked);
}

export async function updateMe(
  ctx: UsersContext,
  userId: string,
  input: {
    display_name?: string;
    timezone?: string;
    followup_after_days?: number;
    stale_after_days?: number;
    digest_hour?: number;
    digest_enabled?: boolean;
  },
) {
  if (input.timezone !== undefined && !isValidIanaTimezone(input.timezone)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { timezone: "Must be a valid IANA timezone" },
    });
  }
  const updated =
    Object.keys(input).length > 0
      ? await repo.updateUserProfile(ctx.db, userId, input)
      : await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!updated) throw new AppError(404, "not_found", "User not found.");
  const tgLinked = await authRepo.isTelegramLinked(ctx.db, userId);
  return toUserProfile(updated, tgLinked);
}

export async function changePassword(
  ctx: UsersContext,
  userId: string,
  input: { current_password: string; new_password: string },
): Promise<void> {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");
  if (!user.password_hash) {
    throw new AppError(
      400,
      "validation_failed",
      "Password management is handled by Neon Auth for this account.",
    );
  }

  const matches = await verifyPassword(input.current_password, user.password_hash);
  if (!matches) {
    throw new AppError(401, "unauthorized", "Current password is incorrect.");
  }

  if (isBreachedPassword(input.new_password)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { new_password: "This password is too common or breached. Choose another." },
    });
  }

  const nextHash = await hashPassword(input.new_password, argon2ParamsFromEnv(ctx.env));
  const now = ctx.clock.now();
  await withTransaction(ctx.db, async (trx) => {
    await repo.updatePasswordHash(trx, userId, nextHash);
    await authRepo.revokeAllUserRefreshTokens(trx, userId, now);
  });
}

export async function deleteMe(
  ctx: UsersContext,
  userId: string,
  confirmEmail: string,
): Promise<void> {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");
  if (user.email.toLowerCase() !== confirmEmail.toLowerCase()) {
    throw new AppError(400, "validation_failed", "Confirmation email does not match.", {
      fields: { confirm_email: "Must match your account email" },
    });
  }
  await withTransaction(ctx.db, async (trx) => {
    await repo.deleteUserAccount(trx, userId);
  });
}

export async function getUsage(ctx: UsersContext, userId: string) {
  const counts = await repo.getUserUsageCounts(ctx.db, userId);
  const ratio = counts.estimatedBytes / FREE_STORAGE_LIMIT_BYTES;
  return {
    applications: counts.applications,
    companies: counts.companies,
    contacts: counts.contacts,
    documents: counts.documents,
    interviews: counts.interviews,
    reminders: counts.reminders,
    notifications: counts.notifications,
    estimated_bytes: counts.estimatedBytes,
    storage_limit_bytes: FREE_STORAGE_LIMIT_BYTES,
    usage_ratio: Number(ratio.toFixed(4)),
    warning: ratio >= 0.7,
  };
}

export async function rotateCalendarToken(ctx: UsersContext, userId: string) {
  const rawToken = generateOpaqueToken();
  await repo.setCalendarTokenHash(ctx.db, userId, sha256Buffer(rawToken));
  const base = ctx.env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  return {
    calendar_url: `${base}/api/v1/calendar/${rawToken}.ics`,
  };
}
