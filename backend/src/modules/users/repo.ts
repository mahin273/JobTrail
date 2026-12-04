import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

export async function updateUserProfile(
  db: DbClient,
  userId: string,
  patch: {
    display_name?: string;
    timezone?: string;
    followup_after_days?: number;
    stale_after_days?: number;
    digest_hour?: number;
    digest_enabled?: boolean;
  },
) {
  return db
    .updateTable("users")
    .set(patch)
    .where("id", "=", userId)
    .returning([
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
    ])
    .executeTakeFirst();
}

export async function updatePasswordHash(
  db: DbClient,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await db
    .updateTable("users")
    .set({ password_hash: passwordHash })
    .where("id", "=", userId)
    .execute();
}

export async function setCalendarTokenHash(
  db: DbClient,
  userId: string,
  tokenHash: Buffer,
): Promise<void> {
  await db
    .updateTable("users")
    .set({ calendar_token_hash: tokenHash })
    .where("id", "=", userId)
    .execute();
}

export async function deleteUserAccount(db: DbClient, userId: string): Promise<void> {
  // Delete applications first because applications.company_id uses ON DELETE RESTRICT
  await db.deleteFrom("applications").where("user_id", "=", userId).execute();
  await db.deleteFrom("users").where("id", "=", userId).execute();
}

export async function getUserUsageCounts(db: DbClient, userId: string) {
  const countTable = async (
    table:
      | "applications"
      | "companies"
      | "contacts"
      | "documents"
      | "interviews"
      | "reminders"
      | "notifications",
  ) => {
    const row = await db
      .selectFrom(table)
      .select(sql<string>`count(*)`.as("c"))
      .where("user_id", "=", userId)
      .executeTakeFirst();
    return Number(row?.c ?? 0);
  };

  const [applications, companies, contacts, documents, interviews, reminders, notifications, jdBytesRow] =
    await Promise.all([
      countTable("applications"),
      countTable("companies"),
      countTable("contacts"),
      countTable("documents"),
      countTable("interviews"),
      countTable("reminders"),
      countTable("notifications"),
      db
        .selectFrom("applications")
        .select(sql<string>`coalesce(sum(octet_length(job_description)), 0)`.as("bytes"))
        .where("user_id", "=", userId)
        .executeTakeFirst(),
    ]);

  const jdBytes = Number(jdBytesRow?.bytes ?? 0);
  const overheadBytes =
    applications * 5120 +
    (companies + contacts + documents + interviews + reminders + notifications) * 1024;

  return {
    applications,
    companies,
    contacts,
    documents,
    interviews,
    reminders,
    notifications,
    estimatedBytes: jdBytes + overheadBytes,
  };
}
