import type {
  ApplicationDetail,
  ApplicationStatus,
  ApplicationSummary,
  ApplicationWarning,
  Note,
  Tag,
} from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { dateColumnToIso } from "../../clock/timezone.js";
import { type DbClient, withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import * as authRepo from "../auth/repo.js";
import * as companyRepo from "../companies/repo.js";
import {
  cancelAllOpenAutoRemindersForApplication,
  deleteOpenAutoReminder,
  deleteOpenUndispatchedAutoReminder,
  logActivity,
  upsertAutoReminder,
} from "../reminders/auto.js";
import * as tagRepo from "../tags/repo.js";
import { computeJobUrlHash, findDuplicateApplications } from "./dedupe.js";
import { computeDeadlineReminderDueAt, isClosedStatus, planStatusChange } from "./domain.js";
import * as repo from "./repo.js";

export interface ApplicationsContext {
  db: Kysely<DB>;
  clock: Clock;
}

function numOrNull(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

function toSummaryDto(
  row: {
    id: string;
    company_id: string;
    company_live_name?: string;
    company_name_snapshot: string;
    title: string;
    status: string;
    source: string;
    job_url: string;
    location: string;
    work_mode: string | null;
    employment_type: string | null;
    salary_min: string | number | null;
    salary_max: string | number | null;
    salary_currency: string | null;
    salary_period: string | null;
    priority: number;
    applied_on: Date | string | null;
    deadline_on: Date | string | null;
    resume_document_id: string | null;
    cover_letter_document_id: string | null;
    outcome_reason: string;
    closed_at: Date | null;
    last_activity_at: Date;
    archived_at: Date | null;
    created_at: Date;
    updated_at: Date;
  },
  tags: Tag[],
  nextReminder: { id: string; kind: string; title: string; due_at: Date } | null,
): ApplicationSummary {
  return {
    id: row.id,
    company: {
      id: row.company_id,
      name: row.company_live_name ?? row.company_name_snapshot,
    },
    company_name_snapshot: row.company_name_snapshot,
    title: row.title,
    status: row.status as ApplicationStatus,
    source: row.source,
    job_url: row.job_url,
    location: row.location,
    work_mode: row.work_mode as ApplicationSummary["work_mode"],
    employment_type: row.employment_type as ApplicationSummary["employment_type"],
    salary_min: numOrNull(row.salary_min),
    salary_max: numOrNull(row.salary_max),
    salary_currency: row.salary_currency,
    salary_period: row.salary_period as ApplicationSummary["salary_period"],
    priority: row.priority,
    applied_on: dateColumnToIso(row.applied_on),
    deadline_on: dateColumnToIso(row.deadline_on),
    resume_document_id: row.resume_document_id,
    cover_letter_document_id: row.cover_letter_document_id,
    outcome_reason: row.outcome_reason,
    closed_at: row.closed_at ? row.closed_at.toISOString() : null,
    last_activity_at: row.last_activity_at.toISOString(),
    archived_at: row.archived_at ? row.archived_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    tags,
    next_reminder: nextReminder
      ? {
          id: nextReminder.id,
          kind: nextReminder.kind,
          title: nextReminder.title,
          due_at: nextReminder.due_at.toISOString(),
        }
      : null,
  };
}

export async function listApplications(
  ctx: ApplicationsContext,
  userId: string,
  filters: repo.ApplicationListFilters,
) {
  if (!repo.isValidApplicationSort(filters.sort)) {
    throw new AppError(400, "validation_failed", "Invalid sort parameter.", {
      fields: { sort: "Unsupported sort field" },
    });
  }

  let staleAfterDays = filters.staleAfterDays;
  if (filters.stale && staleAfterDays === undefined) {
    const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
    staleAfterDays = user?.stale_after_days ?? 21;
  }

  const { rows, total } = await repo.listApplications(ctx.db, userId, {
    ...filters,
    staleAfterDays,
  });

  const ids = rows.map((r) => r.id);
  const [tagRows, reminderRows] = await Promise.all([
    repo.findTagsForApplications(ctx.db, userId, ids),
    repo.findNextOpenRemindersForApplications(ctx.db, userId, ids),
  ]);

  const tagsByApp = new Map<string, Tag[]>();
  for (const t of tagRows) {
    const list = tagsByApp.get(t.application_id) ?? [];
    list.push({ id: t.id, name: t.name, color: t.color });
    tagsByApp.set(t.application_id, list);
  }

  const reminderByApp = new Map<string, { id: string; kind: string; title: string; due_at: Date }>();
  for (const r of reminderRows) {
    if (r.application_id && !reminderByApp.has(r.application_id)) {
      reminderByApp.set(r.application_id, {
        id: r.id,
        kind: r.kind,
        title: r.title,
        due_at: r.due_at,
      });
    }
  }

  return {
    items: rows.map((r) =>
      toSummaryDto(r, tagsByApp.get(r.id) ?? [], reminderByApp.get(r.id) ?? null),
    ),
    total,
    limit: filters.limit,
    offset: filters.offset,
  };
}

export async function checkDuplicates(
  ctx: ApplicationsContext,
  userId: string,
  input: { job_url?: string; company?: string; title?: string },
) {
  const matches = await findDuplicateApplications(ctx.db, userId, input);
  return { matches };
}

export async function createApplication(
  ctx: ApplicationsContext,
  userId: string,
  input: {
    company?: string;
    company_id?: string;
    title: string;
    status: ApplicationStatus;
    source: string;
    job_url: string;
    location: string;
    work_mode?: "onsite" | "hybrid" | "remote" | null;
    employment_type?: "full_time" | "part_time" | "contract" | "internship" | "other" | null;
    salary_min?: number | null;
    salary_max?: number | null;
    salary_currency?: string | null;
    salary_period?: "hour" | "month" | "year" | null;
    priority: number;
    applied_on?: string | null;
    deadline_on?: string | null;
    job_description: string;
    resume_document_id?: string | null;
    cover_letter_document_id?: string | null;
    tags?: string[];
  },
  opts?: { importBatchId?: string },
): Promise<ApplicationDetail> {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  const now = ctx.clock.now();
  const docIds = [input.resume_document_id, input.cover_letter_document_id].filter(
    (x): x is string => Boolean(x),
  );

  const dupMatches = await findDuplicateApplications(ctx.db, userId, {
    job_url: input.job_url,
    company: input.company,
    company_id: input.company_id,
    title: input.title,
  });

  const createdId = await withTransaction(ctx.db, async (trx) => {
    if (docIds.length > 0) {
      const ownsDocs = await repo.verifyOwnedDocumentIds(trx, userId, docIds);
      if (!ownsDocs) {
        throw new AppError(404, "not_found", "Referenced document not found.");
      }
    }

    let companyRow;
    if (input.company_id) {
      companyRow = await companyRepo.findCompanyById(trx, userId, input.company_id);
      if (!companyRow) {
        throw new AppError(404, "not_found", "Referenced company not found.");
      }
    } else if (input.company) {
      companyRow = await companyRepo.findOrCreateCompanyByName(trx, userId, input.company);
    } else {
      throw new AppError(400, "validation_failed", "company or company_id is required.");
    }

    const plan = planStatusChange({
      fromStatus: null,
      toStatus: input.status,
      currentAppliedOn: input.applied_on ?? null,
      now,
      timezone: user.timezone,
      followupAfterDays: user.followup_after_days,
    });

    const effectiveAppliedOn = input.applied_on ?? plan.setAppliedOn ?? null;
    const jobUrlHash = input.job_url ? computeJobUrlHash(input.job_url) : null;

    const appRow = await repo.insertApplication(trx, {
      userId,
      companyId: companyRow.id,
      companyNameSnapshot: companyRow.name,
      title: input.title,
      status: input.status,
      source: input.source,
      jobUrl: input.job_url,
      jobUrlHash,
      location: input.location,
      workMode: input.work_mode ?? null,
      employmentType: input.employment_type ?? null,
      salaryMin: input.salary_min ?? null,
      salaryMax: input.salary_max ?? null,
      salaryCurrency: input.salary_currency ?? null,
      salaryPeriod: input.salary_period ?? null,
      priority: input.priority,
      appliedOn: effectiveAppliedOn,
      deadlineOn: input.deadline_on ?? null,
      jobDescription: input.job_description,
      resumeDocumentId: input.resume_document_id ?? null,
      coverLetterDocumentId: input.cover_letter_document_id ?? null,
      closedAt: plan.setClosedAt === "now" ? now : null,
      lastActivityAt: now,
      importBatchId: opts?.importBatchId ?? null,
    });

    await repo.insertStatusEvent(trx, {
      applicationId: appRow.id,
      userId,
      fromStatus: null,
      toStatus: input.status,
      occurredAt: now,
      note: "",
    });

    await logActivity(trx, {
      userId,
      applicationId: appRow.id,
      kind: "created",
      summary: `Added ${companyRow.name} — ${input.title}`,
      occurredAt: now,
    });

    if (plan.upsertFollowupDueAt) {
      await upsertAutoReminder(trx, {
        userId,
        applicationId: appRow.id,
        interviewId: null,
        kind: "follow_up",
        title: `Follow up — ${companyRow.name}`,
        dueAt: plan.upsertFollowupDueAt,
        autoKey: `followup:${appRow.id}`,
      });
    }

    if (input.deadline_on && !isClosedStatus(input.status)) {
      const dueAt = computeDeadlineReminderDueAt(input.deadline_on, user.timezone);
      if (dueAt.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId: appRow.id,
          interviewId: null,
          kind: "deadline",
          title: `Application deadline — ${companyRow.name}`,
          dueAt,
          autoKey: `deadline:${appRow.id}`,
        });
      }
    }

    if (input.tags && input.tags.length > 0) {
      const resolvedIds: string[] = [];
      for (const name of input.tags) {
        const tag = await tagRepo.findOrCreateTagByName(trx, userId, name);
        resolvedIds.push(tag.id);
      }
      await repo.replaceApplicationTags(trx, appRow.id, resolvedIds);
    }

    return appRow.id;
  });

  const detail = await getApplicationDetail(ctx, userId, createdId);
  const warnings: ApplicationWarning[] = dupMatches.map((m) => ({
    code: m.reason,
    application_id: m.id,
    title: m.title,
    company: m.company,
    applied_on: m.applied_on,
  }));
  return { ...detail, warnings };
}

export async function getApplicationDetail(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
  expand?: string[],
): Promise<ApplicationDetail> {
  const row = await repo.findApplicationById(ctx.db, userId, id);
  if (!row) throw new AppError(404, "not_found", "Application not found.");

  const expandSet = new Set(expand ?? []);
  const docIds = [row.resume_document_id, row.cover_letter_document_id].filter(
    (x): x is string => Boolean(x),
  );

  const [tagRows, reminderRows, docRows, contacts, events, notes, interviews, reminders] =
    await Promise.all([
      repo.findTagsForApplications(ctx.db, userId, [id]),
      repo.findNextOpenRemindersForApplications(ctx.db, userId, [id]),
      repo.findDocumentSummariesByIds(ctx.db, userId, docIds),
      repo.listApplicationContacts(ctx.db, userId, id),
      expandSet.has("events") ? repo.listApplicationTimeline(ctx.db, userId, id) : Promise.resolve(undefined),
      expandSet.has("notes") ? repo.listApplicationNotes(ctx.db, userId, id) : Promise.resolve(undefined),
      expandSet.has("interviews") ? repo.listApplicationInterviews(ctx.db, userId, id) : Promise.resolve(undefined),
      expandSet.has("reminders") ? repo.listApplicationReminders(ctx.db, userId, id) : Promise.resolve(undefined),
    ]);

  const summary = toSummaryDto(
    row,
    tagRows.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    reminderRows[0] ?? null,
  );

  const docMap = new Map(
    docRows.map((d) => [
      d.id,
      {
        id: d.id,
        label: d.label,
        url: d.url,
        has_file: Boolean(d.storage_key),
        file_name: d.file_name,
      },
    ]),
  );

  return {
    ...summary,
    job_description: row.job_description,
    resume_document: row.resume_document_id ? docMap.get(row.resume_document_id) ?? null : null,
    cover_letter_document: row.cover_letter_document_id
      ? docMap.get(row.cover_letter_document_id) ?? null
      : null,
    contacts,
    ...(events !== undefined ? { events } : {}),
    ...(notes !== undefined
      ? {
          notes: notes.map((n) => ({
            id: n.id,
            application_id: n.application_id,
            body: n.body,
            created_at: n.created_at.toISOString(),
            updated_at: n.updated_at.toISOString(),
          })),
        }
      : {}),
    ...(interviews !== undefined
      ? {
          interviews: interviews.map((i) => ({
            ...i,
            scheduled_at: i.scheduled_at.toISOString(),
            created_at: i.created_at.toISOString(),
            updated_at: i.updated_at.toISOString(),
          })),
        }
      : {}),
    ...(reminders !== undefined
      ? {
          reminders: reminders.map((r) => ({
            ...r,
            due_at: r.due_at.toISOString(),
            done_at: r.done_at ? r.done_at.toISOString() : null,
            dispatched_at: r.dispatched_at ? r.dispatched_at.toISOString() : null,
            telegram_sent_at: r.telegram_sent_at ? r.telegram_sent_at.toISOString() : null,
            created_at: r.created_at.toISOString(),
            updated_at: r.updated_at.toISOString(),
          })),
        }
      : {}),
  };
}

export async function updateApplication(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
  patch: {
    company_id?: string;
    title?: string;
    source?: string;
    job_url?: string;
    location?: string;
    work_mode?: "onsite" | "hybrid" | "remote" | null;
    employment_type?: "full_time" | "part_time" | "contract" | "internship" | "other" | null;
    salary_min?: number | null;
    salary_max?: number | null;
    salary_currency?: string | null;
    salary_period?: "hour" | "month" | "year" | null;
    priority?: number;
    applied_on?: string | null;
    deadline_on?: string | null;
    job_description?: string;
    resume_document_id?: string | null;
    cover_letter_document_id?: string | null;
    outcome_reason?: string;
  },
): Promise<ApplicationDetail> {
  const existing = await repo.findApplicationById(ctx.db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");

  // Enforce salary_min <= salary_max across partial update
  const effectiveMin =
    patch.salary_min !== undefined ? patch.salary_min : numOrNull(existing.salary_min);
  const effectiveMax =
    patch.salary_max !== undefined ? patch.salary_max : numOrNull(existing.salary_max);
  if (effectiveMin !== null && effectiveMax !== null && effectiveMin > effectiveMax) {
    throw new AppError(400, "validation_failed", "One or more fields are invalid.", {
      fields: { salary_max: "must be >= salary_min" },
    });
  }

  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  const now = ctx.clock.now();

  await withTransaction(ctx.db, async (trx) => {
    const dbPatch: Record<string, unknown> = {};

    let effectiveCompanyName = existing.company_name_snapshot;
    if (patch.company_id !== undefined) {
      const comp = await companyRepo.findCompanyById(trx, userId, patch.company_id);
      if (!comp) throw new AppError(404, "not_found", "Referenced company not found.");
      dbPatch.company_id = comp.id;
      if (patch.company_id !== existing.company_id) {
        dbPatch.company_name_snapshot = comp.name;
        effectiveCompanyName = comp.name;
      }
    }

    const docIds = [patch.resume_document_id, patch.cover_letter_document_id].filter(
      (x): x is string => typeof x === "string",
    );
    if (docIds.length > 0) {
      const ownsDocs = await repo.verifyOwnedDocumentIds(trx, userId, docIds);
      if (!ownsDocs) throw new AppError(404, "not_found", "Referenced document not found.");
    }

    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.source !== undefined) dbPatch.source = patch.source;
    if (patch.job_url !== undefined) {
      dbPatch.job_url = patch.job_url;
      dbPatch.job_url_hash = patch.job_url ? computeJobUrlHash(patch.job_url) : null;
    }
    if (patch.location !== undefined) dbPatch.location = patch.location;
    if (patch.work_mode !== undefined) dbPatch.work_mode = patch.work_mode;
    if (patch.employment_type !== undefined) dbPatch.employment_type = patch.employment_type;
    if (patch.salary_min !== undefined) dbPatch.salary_min = patch.salary_min;
    if (patch.salary_max !== undefined) dbPatch.salary_max = patch.salary_max;
    if (patch.salary_currency !== undefined) dbPatch.salary_currency = patch.salary_currency;
    if (patch.salary_period !== undefined) dbPatch.salary_period = patch.salary_period;
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.applied_on !== undefined) dbPatch.applied_on = patch.applied_on;
    if (patch.deadline_on !== undefined) dbPatch.deadline_on = patch.deadline_on;
    if (patch.job_description !== undefined) dbPatch.job_description = patch.job_description;
    if (patch.resume_document_id !== undefined) {
      dbPatch.resume_document_id = patch.resume_document_id;
    }
    if (patch.cover_letter_document_id !== undefined) {
      dbPatch.cover_letter_document_id = patch.cover_letter_document_id;
    }
    if (patch.outcome_reason !== undefined) dbPatch.outcome_reason = patch.outcome_reason;

    if (Object.keys(dbPatch).length > 0) {
      await repo.updateApplicationFields(trx, userId, id, dbPatch);
    }

    if (patch.deadline_on !== undefined) {
      if (patch.deadline_on === null || isClosedStatus(existing.status)) {
        await deleteOpenAutoReminder(trx, userId, `deadline:${id}`);
      } else {
        const dueAt = computeDeadlineReminderDueAt(patch.deadline_on, user.timezone);
        if (dueAt.getTime() > now.getTime()) {
          await upsertAutoReminder(trx, {
            userId,
            applicationId: id,
            interviewId: null,
            kind: "deadline",
            title: `Application deadline — ${effectiveCompanyName}`,
            dueAt,
            autoKey: `deadline:${id}`,
          });
        } else {
          await deleteOpenAutoReminder(trx, userId, `deadline:${id}`);
        }
      }
    }
  });

  return getApplicationDetail(ctx, userId, id);
}

export async function applyStatusTransitionInTx(
  trx: DbClient,
  input: {
    userId: string;
    applicationId: string;
    to: ApplicationStatus;
    occurredAt: Date;
    note: string;
    outcomeReason?: string;
    timezone: string;
    followupAfterDays: number;
    now: Date;
  },
): Promise<{ changed: boolean }> {
  const locked = await repo.findApplicationForUpdate(trx, input.userId, input.applicationId);
  if (!locked) {
    throw new AppError(404, "not_found", "Application not found.");
  }

  if (locked.status === input.to) {
    if (input.outcomeReason !== undefined) {
      await repo.updateApplicationFields(trx, input.userId, input.applicationId, {
        outcome_reason: input.outcomeReason,
      });
    }
    return { changed: false };
  }

  const fromStatus = locked.status as ApplicationStatus;
  const currentAppliedOn = dateColumnToIso(locked.applied_on);

  const plan = planStatusChange({
    fromStatus,
    toStatus: input.to,
    currentAppliedOn,
    now: input.now,
    timezone: input.timezone,
    followupAfterDays: input.followupAfterDays,
  });

  await repo.insertStatusEvent(trx, {
    applicationId: input.applicationId,
    userId: input.userId,
    fromStatus,
    toStatus: input.to,
    occurredAt: input.occurredAt,
    note: input.note,
  });

  const patch: Record<string, unknown> = {
    status: input.to,
    last_activity_at: input.now,
  };
  if (plan.setAppliedOn !== null) patch.applied_on = plan.setAppliedOn;
  if (plan.setClosedAt === "now") patch.closed_at = input.now;
  if (plan.setClosedAt === "null") patch.closed_at = null;
  if (input.outcomeReason !== undefined) patch.outcome_reason = input.outcomeReason;

  await repo.updateApplicationFields(trx, input.userId, input.applicationId, patch);

  if (plan.deleteOpenFollowup) {
    await deleteOpenUndispatchedAutoReminder(trx, input.userId, `followup:${input.applicationId}`);
  }
  if (plan.cancelAllOpenAutoReminders) {
    await cancelAllOpenAutoRemindersForApplication(trx, input.userId, input.applicationId);
  }
  if (plan.upsertFollowupDueAt) {
    await upsertAutoReminder(trx, {
      userId: input.userId,
      applicationId: input.applicationId,
      interviewId: null,
      kind: "follow_up",
      title: `Follow up — ${locked.company_name_snapshot}`,
      dueAt: plan.upsertFollowupDueAt,
      autoKey: `followup:${input.applicationId}`,
    });
  }

  return { changed: true };
}

export async function changeApplicationStatus(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
  input: {
    to: ApplicationStatus;
    occurred_at?: string;
    note: string;
    outcome_reason?: string;
  },
): Promise<ApplicationDetail> {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  const now = ctx.clock.now();
  const occurredAt = input.occurred_at ? new Date(input.occurred_at) : now;

  await withTransaction(ctx.db, async (trx) => {
    await applyStatusTransitionInTx(trx, {
      userId,
      applicationId: id,
      to: input.to,
      occurredAt,
      note: input.note,
      outcomeReason: input.outcome_reason,
      timezone: user.timezone,
      followupAfterDays: user.followup_after_days,
      now,
    });
  });

  return getApplicationDetail(ctx, userId, id);
}

export async function archiveApplication(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
  archived: boolean,
): Promise<ApplicationDetail> {
  const existing = await repo.findApplicationById(ctx.db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");

  await repo.updateApplicationFields(ctx.db, userId, id, {
    archived_at: archived ? ctx.clock.now() : null,
  });

  return getApplicationDetail(ctx, userId, id);
}

export async function deleteApplication(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
  confirm: boolean,
): Promise<void> {
  if (!confirm) {
    throw new AppError(400, "bad_request", "Hard delete requires confirm=true.");
  }
  const deleted = await repo.deleteApplicationById(ctx.db, userId, id);
  if (!deleted) throw new AppError(404, "not_found", "Application not found.");
}

export async function touchApplication(
  ctx: ApplicationsContext,
  userId: string,
  id: string,
): Promise<ApplicationDetail> {
  const existing = await repo.findApplicationById(ctx.db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");

  const now = ctx.clock.now();
  await withTransaction(ctx.db, async (trx) => {
    await repo.updateApplicationFields(trx, userId, id, { last_activity_at: now });
    await logActivity(trx, {
      userId,
      applicationId: id,
      kind: "touched",
      summary: "Marked as active",
      occurredAt: now,
    });
  });

  return getApplicationDetail(ctx, userId, id);
}

export async function bulkUpdateApplications(
  ctx: ApplicationsContext,
  userId: string,
  input: {
    ids: string[];
    action: "archive" | "unarchive" | "status" | "add_tag" | "remove_tag";
    payload?: { status?: ApplicationStatus; tag?: string; tag_id?: string };
  },
): Promise<{ updated: number }> {
  const uniqueIds = [...new Set(input.ids)];
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  const now = ctx.clock.now();

  return withTransaction(ctx.db, async (trx) => {
    const owned = await trx
      .selectFrom("applications")
      .select("id")
      .where("user_id", "=", userId)
      .where("id", "in", uniqueIds)
      .execute();

    if (owned.length !== uniqueIds.length) {
      throw new AppError(404, "not_found", "One or more applications were not found.");
    }

    switch (input.action) {
      case "archive": {
        await trx
          .updateTable("applications")
          .set({ archived_at: now })
          .where("user_id", "=", userId)
          .where("id", "in", uniqueIds)
          .execute();
        return { updated: uniqueIds.length };
      }

      case "unarchive": {
        await trx
          .updateTable("applications")
          .set({ archived_at: null })
          .where("user_id", "=", userId)
          .where("id", "in", uniqueIds)
          .execute();
        return { updated: uniqueIds.length };
      }

      case "status": {
        const to = input.payload?.status;
        if (!to) {
          throw new AppError(400, "validation_failed", "payload.status is required.");
        }
        let changedCount = 0;
        for (const appId of uniqueIds) {
          const { changed } = await applyStatusTransitionInTx(trx, {
            userId,
            applicationId: appId,
            to,
            occurredAt: now,
            note: "",
            timezone: user.timezone,
            followupAfterDays: user.followup_after_days,
            now,
          });
          if (changed) changedCount += 1;
        }
        return { updated: changedCount };
      }

      case "add_tag": {
        let tagId = input.payload?.tag_id;
        if (tagId) {
          const t = await tagRepo.findTagById(trx, userId, tagId);
          if (!t) throw new AppError(404, "not_found", "Tag not found.");
        } else if (input.payload?.tag) {
          const t = await tagRepo.findOrCreateTagByName(trx, userId, input.payload.tag);
          tagId = t.id;
        } else {
          throw new AppError(400, "validation_failed", "payload.tag or payload.tag_id is required.");
        }

        await trx
          .insertInto("application_tags")
          .values(uniqueIds.map((id) => ({ application_id: id, tag_id: tagId })))
          .onConflict((oc) => oc.doNothing())
          .execute();
        return { updated: uniqueIds.length };
      }

      case "remove_tag": {
        let tagId = input.payload?.tag_id;
        if (tagId) {
          const t = await tagRepo.findTagById(trx, userId, tagId);
          if (!t) throw new AppError(404, "not_found", "Tag not found.");
        } else if (input.payload?.tag) {
          const t = await tagRepo.findTagByName(trx, userId, input.payload.tag);
          if (!t) return { updated: 0 };
          tagId = t.id;
        } else {
          throw new AppError(400, "validation_failed", "payload.tag or payload.tag_id is required.");
        }

        await trx
          .deleteFrom("application_tags")
          .where("tag_id", "=", tagId)
          .where("application_id", "in", uniqueIds)
          .execute();
        return { updated: uniqueIds.length };
      }
    }
  });
}

export async function replaceApplicationTags(
  ctx: ApplicationsContext,
  userId: string,
  applicationId: string,
  input: { tag_ids?: string[]; tags?: string[] },
): Promise<Tag[]> {
  const existing = await repo.findApplicationById(ctx.db, userId, applicationId);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");

  return withTransaction(ctx.db, async (trx) => {
    let resolvedTags: Tag[] = [];
    if (input.tag_ids !== undefined) {
      const uniqueIds = [...new Set(input.tag_ids)];
      const found = await tagRepo.findTagsByIds(trx, userId, uniqueIds);
      if (found.length !== uniqueIds.length) {
        throw new AppError(404, "not_found", "One or more tags not found.");
      }
      resolvedTags = found;
    } else if (input.tags !== undefined) {
      for (const name of input.tags) {
        const t = await tagRepo.findOrCreateTagByName(trx, userId, name);
        resolvedTags.push(t);
      }
    }

    await repo.replaceApplicationTags(
      trx,
      applicationId,
      resolvedTags.map((t) => t.id),
    );

    return resolvedTags;
  });
}

export async function getApplicationTimeline(
  ctx: ApplicationsContext,
  userId: string,
  applicationId: string,
) {
  const existing = await repo.findApplicationById(ctx.db, userId, applicationId);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");
  return repo.listApplicationTimeline(ctx.db, userId, applicationId);
}

export async function addApplicationNote(
  ctx: ApplicationsContext,
  userId: string,
  applicationId: string,
  body: string,
): Promise<Note> {
  const existing = await repo.findApplicationById(ctx.db, userId, applicationId);
  if (!existing) throw new AppError(404, "not_found", "Application not found.");

  const now = ctx.clock.now();
  const note = await withTransaction(ctx.db, async (trx) => {
    const created = await repo.createNote(trx, userId, applicationId, body);
    await repo.updateApplicationFields(trx, userId, applicationId, { last_activity_at: now });
    await logActivity(trx, {
      userId,
      applicationId,
      kind: "note_added",
      summary: "Added a note",
      occurredAt: now,
    });
    return created;
  });

  return {
    id: note.id,
    application_id: note.application_id,
    body: note.body,
    created_at: note.created_at.toISOString(),
    updated_at: note.updated_at.toISOString(),
  };
}

export async function updateApplicationNote(
  ctx: ApplicationsContext,
  userId: string,
  noteId: string,
  body: string,
): Promise<Note> {
  const updated = await repo.updateNote(ctx.db, userId, noteId, body);
  if (!updated) throw new AppError(404, "not_found", "Note not found.");
  return {
    id: updated.id,
    application_id: updated.application_id,
    body: updated.body,
    created_at: updated.created_at.toISOString(),
    updated_at: updated.updated_at.toISOString(),
  };
}

export async function deleteApplicationNote(
  ctx: ApplicationsContext,
  userId: string,
  noteId: string,
): Promise<void> {
  const deleted = await repo.deleteNote(ctx.db, userId, noteId);
  if (!deleted) throw new AppError(404, "not_found", "Note not found.");
}
