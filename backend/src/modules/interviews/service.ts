import type { Interview } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import * as appRepo from "../applications/repo.js";
import { isValidIanaTimezone } from "../auth/service.js";
import * as contactRepo from "../contacts/repo.js";
import {
  deleteOpenAutoReminder,
  logActivity,
  upsertAutoReminder,
} from "../reminders/auto.js";

function toInterviewDto(row: {
  id: string;
  application_id: string;
  company_name?: string;
  application_title?: string;
  round_no: number;
  kind: string;
  scheduled_at: Date;
  timezone: string;
  duration_min: number;
  mode: string | null;
  location_or_link: string;
  contact_id: string | null;
  contact_name?: string | null;
  status: string;
  outcome: string;
  prep_notes: string;
  feedback_notes: string;
  created_at: Date;
  updated_at: Date;
}): Interview {
  return {
    id: row.id,
    application_id: row.application_id,
    ...(row.company_name !== undefined ? { company_name: row.company_name } : {}),
    ...(row.application_title !== undefined ? { application_title: row.application_title } : {}),
    round_no: row.round_no,
    kind: row.kind as Interview["kind"],
    scheduled_at: row.scheduled_at.toISOString(),
    timezone: row.timezone,
    duration_min: row.duration_min,
    mode: row.mode as Interview["mode"],
    location_or_link: row.location_or_link,
    contact_id: row.contact_id,
    ...(row.contact_name !== undefined ? { contact_name: row.contact_name } : {}),
    status: row.status as Interview["status"],
    outcome: row.outcome as Interview["outcome"],
    prep_notes: row.prep_notes,
    feedback_notes: row.feedback_notes,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function listInterviews(
  db: Kysely<DB>,
  userId: string,
  opts: { from?: string; to?: string },
): Promise<Interview[]> {
  let q = db
    .selectFrom("interviews as iv")
    .innerJoin("applications as a", "a.id", "iv.application_id")
    .leftJoin("contacts as ct", "ct.id", "iv.contact_id")
    .select([
      "iv.id",
      "iv.application_id",
      "a.company_name_snapshot as company_name",
      "a.title as application_title",
      "iv.round_no",
      "iv.kind",
      "iv.scheduled_at",
      "iv.timezone",
      "iv.duration_min",
      "iv.mode",
      "iv.location_or_link",
      "iv.contact_id",
      "ct.name as contact_name",
      "iv.status",
      "iv.outcome",
      "iv.prep_notes",
      "iv.feedback_notes",
      "iv.created_at",
      "iv.updated_at",
    ])
    .where("iv.user_id", "=", userId);

  if (opts.from) q = q.where("iv.scheduled_at", ">=", new Date(opts.from));
  if (opts.to) q = q.where("iv.scheduled_at", "<=", new Date(opts.to));

  const rows = await q.orderBy("iv.scheduled_at", "asc").execute();
  return rows.map(toInterviewDto);
}

export async function createInterview(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  applicationId: string,
  input: {
    round_no: number;
    kind: Interview["kind"];
    scheduled_at: string;
    timezone: string;
    duration_min: number;
    mode?: Interview["mode"] | null;
    location_or_link: string;
    contact_id?: string | null;
    prep_notes: string;
  },
): Promise<Interview> {
  if (!isValidIanaTimezone(input.timezone)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { timezone: "Must be a valid IANA timezone" },
    });
  }

  const now = clock.now();
  const scheduledAt = new Date(input.scheduled_at);

  const { created, companyName, appTitle, suggestInterviewing } = await withTransaction(
    db,
    async (trx) => {
      const appRow = await appRepo.findApplicationById(trx, userId, applicationId);
      if (!appRow) {
        throw new AppError(404, "not_found", "Application not found.");
      }

      if (input.contact_id) {
        const contact = await contactRepo.findContactById(trx, userId, input.contact_id);
        if (!contact) {
          throw new AppError(404, "not_found", "Referenced contact not found.");
        }
      }

      const row = await trx
        .insertInto("interviews")
        .values({
          application_id: applicationId,
          user_id: userId,
          round_no: input.round_no,
          kind: input.kind,
          scheduled_at: scheduledAt,
          timezone: input.timezone,
          duration_min: input.duration_min,
          mode: input.mode ?? null,
          location_or_link: input.location_or_link,
          contact_id: input.contact_id ?? null,
          prep_notes: input.prep_notes,
        })
        .returningAll()
        .executeTakeFirstOrThrow();

      await appRepo.updateApplicationFields(trx, userId, applicationId, {
        last_activity_at: now,
      });

      await logActivity(trx, {
        userId,
        applicationId,
        kind: "interview_added",
        summary: `Scheduled round ${input.round_no} (${input.kind})`,
        occurredAt: now,
      });

      const due24 = new Date(scheduledAt.getTime() - 24 * 60 * 60 * 1000);
      if (due24.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId,
          interviewId: row.id,
          kind: "interview_prep",
          title: `Prep for ${appRow.company_name_snapshot} (${input.kind})`,
          dueAt: due24,
          autoKey: `iv24:${row.id}`,
        });
      }

      const due2 = new Date(scheduledAt.getTime() - 2 * 60 * 60 * 1000);
      if (due2.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId,
          interviewId: row.id,
          kind: "interview_upcoming",
          title: `Interview in 2h — ${appRow.company_name_snapshot} (${input.kind})`,
          dueAt: due2,
          autoKey: `iv2:${row.id}`,
        });
      }

      const preInterviewStatuses = new Set(["wishlist", "applied", "screening", "assessment"]);
      return {
        created: row,
        companyName: appRow.company_name_snapshot,
        appTitle: appRow.title,
        suggestInterviewing: preInterviewStatuses.has(appRow.status),
      };
    },
  );

  return {
    ...toInterviewDto({
      ...created,
      company_name: companyName,
      application_title: appTitle,
    }),
    suggest_status_interviewing: suggestInterviewing,
  };
}

export async function updateInterview(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  id: string,
  patch: {
    round_no?: number;
    kind?: Interview["kind"];
    scheduled_at?: string;
    timezone?: string;
    duration_min?: number;
    mode?: Interview["mode"] | null;
    location_or_link?: string;
    contact_id?: string | null;
    status?: Interview["status"];
    outcome?: Interview["outcome"];
    prep_notes?: string;
    feedback_notes?: string;
  },
): Promise<Interview> {
  if (patch.timezone !== undefined && !isValidIanaTimezone(patch.timezone)) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { timezone: "Must be a valid IANA timezone" },
    });
  }

  const now = clock.now();

  const updated = await withTransaction(db, async (trx) => {
    const existing = await trx
      .selectFrom("interviews as iv")
      .innerJoin("applications as a", "a.id", "iv.application_id")
      .select([
        "iv.id",
        "iv.application_id",
        "iv.user_id",
        "iv.round_no",
        "iv.kind",
        "iv.scheduled_at",
        "iv.timezone",
        "iv.duration_min",
        "iv.mode",
        "iv.location_or_link",
        "iv.contact_id",
        "iv.status",
        "iv.outcome",
        "iv.prep_notes",
        "iv.feedback_notes",
        "a.company_name_snapshot",
      ])
      .where("iv.id", "=", id)
      .where("iv.user_id", "=", userId)
      .executeTakeFirst();

    if (!existing) {
      throw new AppError(404, "not_found", "Interview not found.");
    }

    if (typeof patch.contact_id === "string") {
      const contact = await contactRepo.findContactById(trx, userId, patch.contact_id);
      if (!contact) {
        throw new AppError(404, "not_found", "Referenced contact not found.");
      }
    }

    const dbPatch: Record<string, unknown> = {};
    if (patch.round_no !== undefined) dbPatch.round_no = patch.round_no;
    if (patch.kind !== undefined) dbPatch.kind = patch.kind;
    if (patch.scheduled_at !== undefined) dbPatch.scheduled_at = new Date(patch.scheduled_at);
    if (patch.timezone !== undefined) dbPatch.timezone = patch.timezone;
    if (patch.duration_min !== undefined) dbPatch.duration_min = patch.duration_min;
    if (patch.mode !== undefined) dbPatch.mode = patch.mode;
    if (patch.location_or_link !== undefined) dbPatch.location_or_link = patch.location_or_link;
    if (patch.contact_id !== undefined) dbPatch.contact_id = patch.contact_id;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.outcome !== undefined) dbPatch.outcome = patch.outcome;
    if (patch.prep_notes !== undefined) dbPatch.prep_notes = patch.prep_notes;
    if (patch.feedback_notes !== undefined) dbPatch.feedback_notes = patch.feedback_notes;

    const row =
      Object.keys(dbPatch).length > 0
        ? await trx
            .updateTable("interviews")
            .set(dbPatch)
            .where("id", "=", id)
            .where("user_id", "=", userId)
            .returningAll()
            .executeTakeFirstOrThrow()
        : await trx
            .selectFrom("interviews")
            .selectAll()
            .where("id", "=", id)
            .where("user_id", "=", userId)
            .executeTakeFirstOrThrow();

    await appRepo.updateApplicationFields(trx, userId, existing.application_id, {
      last_activity_at: now,
    });

    const isDone = row.status === "completed";
    await logActivity(trx, {
      userId,
      applicationId: existing.application_id,
      kind: isDone ? "interview_done" : "interview_updated",
      summary: `Updated round ${row.round_no} (${row.status})`,
      occurredAt: now,
    });

    const inactive =
      row.status === "cancelled" || row.status === "completed" || row.status === "no_show";

    if (inactive) {
      await deleteOpenAutoReminder(trx, userId, `iv24:${row.id}`);
      await deleteOpenAutoReminder(trx, userId, `iv2:${row.id}`);
    } else if (patch.scheduled_at !== undefined || patch.status !== undefined || patch.kind !== undefined) {
      const due24 = new Date(row.scheduled_at.getTime() - 24 * 60 * 60 * 1000);
      if (due24.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId: existing.application_id,
          interviewId: row.id,
          kind: "interview_prep",
          title: `Prep for ${existing.company_name_snapshot} (${row.kind})`,
          dueAt: due24,
          autoKey: `iv24:${row.id}`,
        });
      } else {
        await deleteOpenAutoReminder(trx, userId, `iv24:${row.id}`);
      }

      const due2 = new Date(row.scheduled_at.getTime() - 2 * 60 * 60 * 1000);
      if (due2.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId: existing.application_id,
          interviewId: row.id,
          kind: "interview_upcoming",
          title: `Interview in 2h — ${existing.company_name_snapshot} (${row.kind})`,
          dueAt: due2,
          autoKey: `iv2:${row.id}`,
        });
      } else {
        await deleteOpenAutoReminder(trx, userId, `iv2:${row.id}`);
      }
    }

    return row;
  });

  return toInterviewDto(updated);
}

export async function deleteInterview(db: Kysely<DB>, userId: string, id: string): Promise<void> {
  const res = await db
    .deleteFrom("interviews")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (Number(res.numDeletedRows) === 0) {
    throw new AppError(404, "not_found", "Interview not found.");
  }
}
