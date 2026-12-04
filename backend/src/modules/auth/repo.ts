import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

const USER_AUTH_COLUMNS = [
  "id",
  "email",
  "password_hash",
  "external_auth_id",
  "display_name",
  "timezone",
  "followup_after_days",
  "stale_after_days",
  "digest_hour",
  "digest_enabled",
  "failed_logins",
  "locked_until",
  "created_at",
] as const;

export interface UserAuthRow {
  id: string;
  email: string;
  password_hash: string | null;
  external_auth_id: string | null;
  display_name: string;
  timezone: string;
  followup_after_days: number;
  stale_after_days: number;
  digest_hour: number;
  digest_enabled: boolean;
  failed_logins: number;
  locked_until: Date | null;
  created_at: Date;
}

export async function findUserByEmailForAuth(
  db: DbClient,
  email: string,
): Promise<UserAuthRow | undefined> {
  return db
    .selectFrom("users")
    .select(USER_AUTH_COLUMNS)
    .where("email", "=", email)
    .executeTakeFirst();
}

export async function findUserByIdForAuth(
  db: DbClient,
  userId: string,
): Promise<UserAuthRow | undefined> {
  return db
    .selectFrom("users")
    .select(USER_AUTH_COLUMNS)
    .where("id", "=", userId)
    .executeTakeFirst();
}

export async function findOrProvisionNeonUser(
  db: DbClient,
  input: {
    externalAuthId: string;
    email: string;
    displayName: string;
  },
): Promise<UserAuthRow> {
  const byExternalId = await db
    .selectFrom("users")
    .select(USER_AUTH_COLUMNS)
    .where("external_auth_id", "=", input.externalAuthId)
    .executeTakeFirst();
  if (byExternalId) return byExternalId;

  // Caller verified email_verified === true before invoking this lookup.
  const byEmail = await findUserByEmailForAuth(db, input.email);
  if (byEmail) {
    return db
      .updateTable("users")
      .set({
        external_auth_id: input.externalAuthId,
        ...(byEmail.display_name === "" && input.displayName
          ? { display_name: input.displayName }
          : {}),
      })
      .where("id", "=", byEmail.id)
      .returning(USER_AUTH_COLUMNS)
      .executeTakeFirstOrThrow();
  }

  return db
    .insertInto("users")
    .values({
      email: input.email,
      password_hash: null,
      external_auth_id: input.externalAuthId,
      display_name: input.displayName,
    })
    .onConflict((oc) =>
      oc.column("email").doUpdateSet({
        external_auth_id: input.externalAuthId,
      }),
    )
    .returning(USER_AUTH_COLUMNS)
    .executeTakeFirstOrThrow();
}

export async function createUserRow(
  db: DbClient,
  input: {
    email: string;
    passwordHash: string;
    displayName: string;
    timezone: string;
  },
): Promise<UserAuthRow> {
  return db
    .insertInto("users")
    .values({
      email: input.email,
      password_hash: input.passwordHash,
      display_name: input.displayName,
      timezone: input.timezone,
    })
    .returning(USER_AUTH_COLUMNS)
    .executeTakeFirstOrThrow();
}

export async function recordFailedLogin(
  db: DbClient,
  userId: string,
  now: Date,
): Promise<{ failedLogins: number; lockedUntil: Date | null }> {
  const row = await db
    .selectFrom("users")
    .select(["failed_logins"])
    .where("id", "=", userId)
    .executeTakeFirst();
  const nextCount = (row?.failed_logins ?? 0) + 1;
  const lockedUntil = nextCount >= 10 ? new Date(now.getTime() + 15 * 60 * 1000) : null;

  await db
    .updateTable("users")
    .set({
      failed_logins: nextCount,
      locked_until: lockedUntil,
    })
    .where("id", "=", userId)
    .execute();

  return { failedLogins: nextCount, lockedUntil };
}

export async function resetFailedLogins(db: DbClient, userId: string): Promise<void> {
  await db
    .updateTable("users")
    .set({ failed_logins: 0, locked_until: null })
    .where("id", "=", userId)
    .execute();
}

export async function insertRefreshToken(
  db: DbClient,
  input: {
    id?: string;
    userId: string;
    familyId: string;
    tokenHash: Buffer;
    expiresAt: Date;
    userAgent: string;
  },
) {
  return db
    .insertInto("refresh_tokens")
    .values({
      ...(input.id ? { id: input.id } : {}),
      user_id: input.userId,
      family_id: input.familyId,
      token_hash: input.tokenHash,
      expires_at: input.expiresAt,
      user_agent: input.userAgent.slice(0, 300),
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function findRefreshTokenByHash(db: DbClient, tokenHash: Buffer) {
  return db
    .selectFrom("refresh_tokens")
    .selectAll()
    .where("token_hash", "=", tokenHash)
    .executeTakeFirst();
}

export async function markRefreshTokenReplaced(
  db: DbClient,
  tokenId: string,
  replacedById: string,
  revokedAt: Date,
): Promise<void> {
  await db
    .updateTable("refresh_tokens")
    .set({ revoked_at: revokedAt, replaced_by: replacedById })
    .where("id", "=", tokenId)
    .execute();
}

export async function revokeRefreshTokenById(
  db: DbClient,
  tokenId: string,
  revokedAt: Date,
): Promise<void> {
  await db
    .updateTable("refresh_tokens")
    .set({ revoked_at: revokedAt })
    .where("id", "=", tokenId)
    .where("revoked_at", "is", null)
    .execute();
}

export async function revokeRefreshFamily(
  db: DbClient,
  familyId: string,
  revokedAt: Date,
): Promise<void> {
  await db
    .updateTable("refresh_tokens")
    .set({ revoked_at: revokedAt })
    .where("family_id", "=", familyId)
    .where("revoked_at", "is", null)
    .execute();
}

export async function revokeAllUserRefreshTokens(
  db: DbClient,
  userId: string,
  revokedAt: Date,
): Promise<void> {
  await db
    .updateTable("refresh_tokens")
    .set({ revoked_at: revokedAt })
    .where("user_id", "=", userId)
    .where("revoked_at", "is", null)
    .execute();
}

export async function listApiTokens(db: DbClient, userId: string) {
  return db
    .selectFrom("api_tokens")
    .select(["id", "name", "scopes", "last_used_at", "expires_at", "created_at"])
    .where("user_id", "=", userId)
    .where("revoked_at", "is", null)
    .orderBy("created_at", "desc")
    .execute();
}

export async function createApiTokenRow(
  db: DbClient,
  input: {
    userId: string;
    name: string;
    tokenHash: Buffer;
    scopes: string[];
    expiresAt: Date | null;
  },
) {
  return db
    .insertInto("api_tokens")
    .values({
      user_id: input.userId,
      name: input.name,
      token_hash: input.tokenHash,
      scopes: input.scopes,
      expires_at: input.expiresAt,
    })
    .returning(["id", "name", "scopes", "last_used_at", "expires_at", "created_at"])
    .executeTakeFirstOrThrow();
}

export async function revokeApiTokenRow(
  db: DbClient,
  userId: string,
  tokenId: string,
  revokedAt: Date,
): Promise<boolean> {
  const res = await db
    .updateTable("api_tokens")
    .set({ revoked_at: revokedAt })
    .where("id", "=", tokenId)
    .where("user_id", "=", userId)
    .where("revoked_at", "is", null)
    .executeTakeFirst();
  return Number(res.numUpdatedRows) > 0;
}

export async function findActiveApiTokenByHash(
  db: DbClient,
  tokenHash: Buffer,
  now: Date,
) {
  return db
    .selectFrom("api_tokens")
    .select(["id", "user_id", "scopes", "expires_at"])
    .where("token_hash", "=", tokenHash)
    .where("revoked_at", "is", null)
    .where((eb) => eb.or([eb("expires_at", "is", null), eb("expires_at", ">", now)]))
    .executeTakeFirst();
}

export async function touchApiTokenLastUsed(
  db: DbClient,
  tokenId: string,
  now: Date,
): Promise<void> {
  await db
    .updateTable("api_tokens")
    .set({ last_used_at: now })
    .where("id", "=", tokenId)
    .execute();
}

export async function isTelegramLinked(db: DbClient, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom("telegram_links")
    .select(sql<number>`1`.as("ok"))
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Boolean(row);
}
