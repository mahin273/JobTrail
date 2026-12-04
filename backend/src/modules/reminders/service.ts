import type { Reminder } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { addDaysToIsoDate, formatLocalDate, localDateTimeToUtc } from "../../clock/timezone.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import * as appRepo from "../applications/repo.js";
import * as authRepo from "../auth/repo.js";
import { logActivity } from "./auto.js";

function toReminderDto(row: {
  id: string;
  application_id: string | null;
  interview_id: string | null;
  company_name?: string | null;
  application_title?: string | null;
  kind: string;
  title: string;
  due_at: Date;
  done_at: Date | null;
  resolution: string | null;
  dispatched_at: Date | null;
  telegram_sent_at: Date | null;
  created_at: Date;
  updated_at: Date;
}): Reminder {
  return {
    id: row.id,
    application_id: row.application_id,
    interview_id: row.interview_id,
    ...(row.company_name !== undefined ? { company_name: row.company_name } : {}),
    ...(row.application_title !== undefined ? { application_title: row.application_title } : {}),
    kind: row.kind as Reminder["kind"],
    title: row.title,
    due_at: row.due_at.toISOString(),
    done_at: row.done_at ? row.done_at.toISOString() : null,
    resolution: row.resolution as Reminder["resolution"],
    dispatched_at: row.dispatched_at ? row.dispatched_at.toISOString() : null,
    telegram_sent_at: row.telegram_sent_at ? row.telegram_sent_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export type ReminderStateFilter =
  | "open"
  | "overdue"
  | "today"
  | "upcoming"
  | "done"
  | "dismissed"
  | "recent_done";

export async function listReminders(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  opts: { state?: ReminderStateFilter; from?: string; to?: string },
): Promise<Reminder[]> {
  const user = await authRepo.findUserByIdForAuth(db, userId);
  const tz = user?.timezone ?? "Asia/Dhaka";
  const now = clock.now();
  const todayLocal = formatLocalDate(now, tz);
  const startOfTodayUtc = localDateTimeToUtc(todayLocal, 0, 0, tz);
  const startOfTomorrowUtc = localDateTimeToUtc(addDaysToIsoDate(todayLocal, 1), 0, 0, tz);

  let q = db
    .selectFrom("reminders as r")
    .leftJoin("applications as a", "a.id", "r.application_id")
    .select([
      "r.id",
      "r.application_id",
      "r.interview_id",
      "a.company_name_snapshot as company_name",
      "a.title as application_title",
      "r.kind",
      "r.title",
      "r.due_at",
      "r.done_at",
      "r.resolution",
      "r.dispatched_at",
      "r.telegram_sent_at",
      "r.created_at",
      "r.updated_at",
    ])
    .where("r.user_id", "=", userId);

  switch (opts.state ?? "open") {
    case "open":
      q = q.where("r.done_at", "is", null);
      break;
    case "overdue":
      q = q.where("r.done_at", "is", null).where("r.due_at", "<", now);
      break;
    case "today":
      q = q
        .where("r.done_at", "is", null)
        .where("r.due_at", ">=", startOfTodayUtc)
        .where("r.due_at", "<", startOfTomorrowUtc);
      break;
    case "upcoming":
      q = q.where("r.done_at", "is", null).where("r.due_at", ">=", startOfTomorrowUtc);
      break;
    case "done":
      q = q.where("r.done_at", "is not", null).where("r.resolution", "=", "completed");
      break;
    case "dismissed":
      q = q.where("r.done_at", "is not", null).where("r.resolution", "=", "dismissed");
      break;
    case "recent_done": {
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      q = q
        .where("r.done_at", "is not", null)
        .where("r.resolution", "=", "completed")
        .where("r.done_at", ">=", sevenDaysAgo);
      break;
    }
  }

  if (opts.from) q = q.where("r.due_at", ">=", new Date(opts.from));
  if (opts.to) q = q.where("r.due_at", "<=", new Date(opts.to));

  const rows = await q.orderBy("r.due_at", "asc").limit(200).execute();
  return rows.map(toReminderDto);
}

export async function createReminder(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  input: {
    application_id?: string | null;
    kind: Reminder["kind"];
    title: string;
    due_at: string;
  },
): Promise<Reminder> {
  const now = clock.now();
  const created = await withTransaction(db, async (trx) => {
    if (input.application_id) {
      const appRow = await appRepo.findApplicationById(trx, userId, input.application_id);
      if (!appRow) {
        throw new AppError(404, "not_found", "Referenced application not found.");
      }
    }

    const row = await trx
      .insertInto("reminders")
      .values({
        user_id: userId,
        application_id: input.application_id ?? null,
        kind: input.kind,
        title: input.title,
        due_at: new Date(input.due_at),
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    if (input.application_id) {
      await logActivity(trx, {
        userId,
        applicationId: input.application_id,
        kind: "reminder_created",
        summary: `Added reminder: ${input.title}`,
        occurredAt: now,
      });
    }

    return row;
  });

  return toReminderDto(created);
}

export async function updateReminder(
  db: Kysely<DB>,
  userId: string,
  id: string,
  patch: { title?: string; due_at?: string },
): Promise<Reminder> {
  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.due_at !== undefined) {
    dbPatch.due_at = new Date(patch.due_at);
    dbPatch.dispatched_at = null;
  }

  const updated =
    Object.keys(dbPatch).length > 0
      ? await db
          .updateTable("reminders")
          .set(dbPatch)
          .where("id", "=", id)
          .where("user_id", "=", userId)
          .returningAll()
          .executeTakeFirst()
      : await db
          .selectFrom("reminders")
          .selectAll()
          .where("id", "=", id)
          .where("user_id", "=", userId)
          .executeTakeFirst();

  if (!updated) throw new AppError(404, "not_found", "Reminder not found.");
  return toReminderDto(updated);
}

export async function deleteReminder(db: Kysely<DB>, userId: string, id: string): Promise<void> {
  const res = await db
    .deleteFrom("reminders")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (Number(res.numDeletedRows) === 0) {
    throw new AppError(404, "not_found", "Reminder not found.");
  }
}

export async function resolveReminder(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  id: string,
  resolution: "completed" | "dismissed",
): Promise<Reminder> {
  const now = clock.now();
  const updated = await withTransaction(db, async (trx) => {
    const existing = await trx
      .selectFrom("reminders")
      .selectAll()
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();
    if (!existing) throw new AppError(404, "not_found", "Reminder not found.");

    const row = await trx
      .updateTable("reminders")
      .set({ done_at: now, resolution })
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .returningAll()
      .executeTakeFirstOrThrow();

    if (existing.application_id) {
      if (resolution === "completed") {
        await appRepo.updateApplicationFields(trx, userId, existing.application_id, {
          last_activity_at: now,
        });
      }
      await logActivity(trx, {
        userId,
        applicationId: existing.application_id,
        kind: resolution === "completed" ? "reminder_done" : "reminder_dismissed",
        summary:
          resolution === "completed"
            ? `Completed reminder: ${existing.title}`
            : `Dismissed reminder: ${existing.title}`,
        occurredAt: now,
      });
    }

    return row;
  });

  return toReminderDto(updated);
}

export async function snoozeReminder(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  id: string,
  input: { until?: string; preset?: "1d" | "3d" | "1w" },
): Promise<Reminder> {
  const now = clock.now();
  let nextDue: Date;
  if (input.until) {
    nextDue = new Date(input.until);
  } else {
    const days = input.preset === "1w" ? 7 : input.preset === "3d" ? 3 : 1;
    nextDue = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  }

  const updated = await db
    .updateTable("reminders")
    .set({
      due_at: nextDue,
      dispatched_at: null,
      telegram_sent_at: null,
      dispatch_attempts: 0,
      last_error: "",
      done_at: null,
      resolution: null,
    })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .returningAll()
    .executeTakeFirst();

  if (!updated) throw new AppError(404, "not_found", "Reminder not found.");
  return toReminderDto(updated);
}
