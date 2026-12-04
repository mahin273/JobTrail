import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

export async function upsertAutoReminder(
  db: DbClient,
  input: {
    userId: string;
    applicationId: string | null;
    interviewId: string | null;
    kind: "follow_up" | "interview_prep" | "interview_upcoming" | "deadline";
    title: string;
    dueAt: Date;
    autoKey: string;
  },
): Promise<void> {
  const existing = await db
    .selectFrom("reminders")
    .select(["id"])
    .where("user_id", "=", input.userId)
    .where("auto_key", "=", input.autoKey)
    .where("done_at", "is", null)
    .executeTakeFirst();

  if (existing) {
    await db
      .updateTable("reminders")
      .set({
        title: input.title,
        due_at: input.dueAt,
        dispatched_at: null,
      })
      .where("id", "=", existing.id)
      .execute();
    return;
  }

  await db
    .insertInto("reminders")
    .values({
      user_id: input.userId,
      application_id: input.applicationId,
      interview_id: input.interviewId,
      kind: input.kind,
      title: input.title,
      due_at: input.dueAt,
      auto_key: input.autoKey,
    })
    .execute();
}

export async function deleteOpenUndispatchedAutoReminder(
  db: DbClient,
  userId: string,
  autoKey: string,
): Promise<void> {
  await db
    .deleteFrom("reminders")
    .where("user_id", "=", userId)
    .where("auto_key", "=", autoKey)
    .where("done_at", "is", null)
    .where("dispatched_at", "is", null)
    .execute();
}

export async function deleteOpenAutoReminder(
  db: DbClient,
  userId: string,
  autoKey: string,
): Promise<void> {
  await db
    .deleteFrom("reminders")
    .where("user_id", "=", userId)
    .where("auto_key", "=", autoKey)
    .where("done_at", "is", null)
    .execute();
}

export async function cancelAllOpenAutoRemindersForApplication(
  db: DbClient,
  userId: string,
  applicationId: string,
): Promise<void> {
  await db
    .deleteFrom("reminders")
    .where("user_id", "=", userId)
    .where("application_id", "=", applicationId)
    .where("auto_key", "is not", null)
    .where("done_at", "is", null)
    .execute();
}

export async function logActivity(
  db: DbClient,
  input: {
    userId: string;
    applicationId: string;
    kind:
      | "created"
      | "note_added"
      | "interview_added"
      | "interview_updated"
      | "interview_done"
      | "reminder_created"
      | "reminder_done"
      | "reminder_dismissed"
      | "contact_linked"
      | "document_linked"
      | "touched";
    summary: string;
    metadata?: Record<string, unknown>;
    occurredAt?: Date;
  },
): Promise<void> {
  await db
    .insertInto("activities")
    .values({
      user_id: input.userId,
      application_id: input.applicationId,
      kind: input.kind,
      summary: input.summary,
      metadata: sql`${JSON.stringify(input.metadata ?? {})}::jsonb`,
      ...(input.occurredAt ? { occurred_at: input.occurredAt } : {}),
    })
    .execute();
}
