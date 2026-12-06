import {
  isSafeHttpUrl,
  type ApplicationStatus,
  type CsvFieldKey,
  type CsvPreviewResponse,
  type DateFormatPref,
  type JsonExport,
} from "@jobtrail/contracts";
import { sql } from "kysely";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { dateColumnToIso } from "../../clock/timezone.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import { computeJobUrlHash } from "../applications/dedupe.js";
import { isClosedStatus, planStatusChange } from "../applications/domain.js";
import * as appRepo from "../applications/repo.js";
import * as authRepo from "../auth/repo.js";
import * as companyRepo from "../companies/repo.js";
import { logActivity, upsertAutoReminder } from "../reminders/auto.js";
import {
  escapeCsvCell,
  mapStatusValue,
  parseCsvText,
  parseImportDate,
  parseSalaryRange,
  suggestColumnMapping,
} from "./csv.js";

const MAX_ROWS = 5000;

export interface ImportExportContext {
  db: Kysely<DB>;
  clock: Clock;
}

function extractMappedValues(
  row: Record<string, string>,
  mapping: Record<string, CsvFieldKey | null>,
) {
  const result: Record<CsvFieldKey, string> = {
    company: "",
    title: "",
    status: "",
    source: "",
    job_url: "",
    applied_on: "",
    location: "",
    notes: "",
    salary: "",
  };
  for (const [header, field] of Object.entries(mapping)) {
    if (!field) continue;
    const val = row[header];
    if (val !== undefined && !result[field]) {
      result[field] = val;
    }
  }
  return result;
}

export function previewCsvImport(input: {
  csvText: string;
  dateFormat?: DateFormatPref;
  customMapping?: Record<string, CsvFieldKey | null>;
  statusMap?: Record<string, ApplicationStatus>;
}): CsvPreviewResponse {
  const { headers, rows } = parseCsvText(input.csvText);
  if (headers.length === 0) {
    throw new AppError(400, "validation_failed", "CSV file is empty or missing a header row.");
  }
  if (rows.length > MAX_ROWS) {
    throw new AppError(400, "validation_failed", `CSV exceeds ${MAX_ROWS} row limit.`);
  }

  const mapping = input.customMapping ?? suggestColumnMapping(headers);
  const dateFormat = input.dateFormat ?? "auto";
  const statusMap = input.statusMap ?? {};

  const unmappedStatusesSet = new Set<string>();
  const globalWarnings: string[] = [];
  let ambiguousCount = 0;

  const sampleRows = rows.slice(0, 20).map((raw, idx) => {
    const vals = extractMappedValues(raw, mapping);
    const mappedStatus = mapStatusValue(vals.status, statusMap);
    if (!mappedStatus && vals.status.trim()) {
      unmappedStatusesSet.add(vals.status.trim());
    }
    const parsedDate = parseImportDate(vals.applied_on, dateFormat);
    const salary = parseSalaryRange(vals.salary);
    const rowWarnings: string[] = [];
    if (!vals.company.trim()) rowWarnings.push("Missing company");
    if (!vals.title.trim()) rowWarnings.push("Missing title");
    if (!mappedStatus) rowWarnings.push(`Unmapped status "${vals.status}"`);
    if (parsedDate.error) rowWarnings.push(parsedDate.error);
    if (parsedDate.ambiguous) ambiguousCount += 1;
    if (vals.job_url && !isSafeHttpUrl(vals.job_url)) {
      rowWarnings.push("Invalid or unsafe job URL");
    }

    return {
      row_number: idx + 1,
      raw,
      mapped: {
        company: vals.company,
        title: vals.title,
        status: vals.status,
        mapped_status: mappedStatus,
        source: vals.source || "other",
        job_url: vals.job_url,
        applied_on: parsedDate.date,
        location: vals.location,
        notes: vals.notes,
        salary_min: salary.min,
        salary_max: salary.max,
      },
      warnings: rowWarnings,
    };
  });

  // Also scan remaining rows for unmapped statuses & ambiguous dates
  for (let i = 20; i < rows.length; i += 1) {
    const vals = extractMappedValues(rows[i]!, mapping);
    if (!mapStatusValue(vals.status, statusMap) && vals.status.trim()) {
      unmappedStatusesSet.add(vals.status.trim());
    }
    if (parseImportDate(vals.applied_on, dateFormat).ambiguous) {
      ambiguousCount += 1;
    }
  }

  if (ambiguousCount > 0) {
    globalWarnings.push(
      `${ambiguousCount} row(s) have ambiguous slash dates (e.g. 04/12/2026). Select DD/MM/YYYY or MM/DD/YYYY.`,
    );
  }

  return {
    detected_columns: headers,
    suggested_mapping: mapping,
    unmapped_statuses: [...unmappedStatusesSet],
    sample_rows: sampleRows,
    total_rows: rows.length,
    warnings: globalWarnings,
  };
}

export async function commitCsvImport(
  ctx: ImportExportContext,
  userId: string,
  input: {
    csv_text: string;
    filename: string;
    mapping: Record<string, CsvFieldKey | null>;
    status_map: Record<string, ApplicationStatus>;
    date_format: DateFormatPref;
    skip_duplicates: boolean;
  },
) {
  const { headers, rows } = parseCsvText(input.csv_text);
  if (headers.length === 0 || rows.length === 0) {
    throw new AppError(400, "validation_failed", "CSV contains no data rows.");
  }
  if (rows.length > MAX_ROWS) {
    throw new AppError(400, "validation_failed", `CSV exceeds ${MAX_ROWS} row limit.`);
  }

  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  // Pre-validate all rows cleanly before writing
  const parsedRows: Array<{
    rowNumber: number;
    company: string;
    title: string;
    status: ApplicationStatus;
    source: string;
    jobUrl: string;
    jobUrlHash: Buffer | null;
    appliedOn: string | null;
    location: string;
    notes: string;
    salaryMin: number | null;
    salaryMax: number | null;
  }> = [];
  const rowErrors: Record<string, string> = {};

  for (let i = 0; i < rows.length; i += 1) {
    const rowNum = i + 1;
    const vals = extractMappedValues(rows[i]!, input.mapping);
    const company = vals.company.trim();
    const title = vals.title.trim();
    if (!company) {
      rowErrors[`row_${rowNum}`] = "Company is required";
      continue;
    }
    if (!title) {
      rowErrors[`row_${rowNum}`] = "Title is required";
      continue;
    }

    const mappedStatus = mapStatusValue(vals.status, input.status_map);
    if (!mappedStatus) {
      rowErrors[`row_${rowNum}`] = `Unmapped status "${vals.status}"`;
      continue;
    }

    const parsedDate = parseImportDate(vals.applied_on, input.date_format);
    if (parsedDate.error) {
      rowErrors[`row_${rowNum}`] = parsedDate.error;
      continue;
    }

    const jobUrl = vals.job_url.trim();
    if (jobUrl && !isSafeHttpUrl(jobUrl)) {
      rowErrors[`row_${rowNum}`] = `Unsafe or invalid URL "${jobUrl}"`;
      continue;
    }

    const salary = parseSalaryRange(vals.salary);
    parsedRows.push({
      rowNumber: rowNum,
      company: company.slice(0, 200),
      title: title.slice(0, 200),
      status: mappedStatus,
      source: (vals.source.trim() || "import").slice(0, 40),
      jobUrl,
      jobUrlHash: jobUrl ? computeJobUrlHash(jobUrl) : null,
      appliedOn: parsedDate.date,
      location: vals.location.trim().slice(0, 200),
      notes: vals.notes.trim().slice(0, 10000),
      salaryMin: salary.min,
      salaryMax: salary.max,
    });
  }

  if (Object.keys(rowErrors).length > 0) {
    throw new AppError(
      422,
      "unprocessable",
      "One or more CSV rows could not be imported.",
      { fields: rowErrors },
    );
  }

  const now = ctx.clock.now();

  return withTransaction(ctx.db, async (trx) => {
    const batch = await trx
      .insertInto("import_batches")
      .values({
        user_id: userId,
        filename: input.filename.slice(0, 200),
        row_count: 0,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    let created = 0;
    let skipped = 0;

    for (const r of parsedRows) {
      if (input.skip_duplicates) {
        if (r.jobUrlHash) {
          const dupUrl = await trx
            .selectFrom("applications")
            .select("id")
            .where("user_id", "=", userId)
            .where("job_url_hash", "=", r.jobUrlHash)
            .executeTakeFirst();
          if (dupUrl) {
            skipped += 1;
            continue;
          }
        }
        let dupKeyQuery = trx
          .selectFrom("applications")
          .select("id")
          .where("user_id", "=", userId)
          .where(sql<boolean>`lower(company_name_snapshot) = lower(${r.company})`)
          .where(sql<boolean>`lower(title) = lower(${r.title})`);
        if (r.appliedOn) {
          dupKeyQuery = dupKeyQuery.where("applied_on", "=", r.appliedOn as unknown as Date);
        } else {
          dupKeyQuery = dupKeyQuery.where("applied_on", "is", null);
        }
        const dupKey = await dupKeyQuery.executeTakeFirst();
        if (dupKey) {
          skipped += 1;
          continue;
        }
      }

      const company = await companyRepo.findOrCreateCompanyByName(trx, userId, r.company);
      const plan = planStatusChange({
        fromStatus: null,
        toStatus: r.status,
        currentAppliedOn: r.appliedOn,
        now,
        timezone: user.timezone,
        followupAfterDays: user.followup_after_days,
      });

      const effectiveAppliedOn = r.appliedOn ?? plan.setAppliedOn ?? null;
      const occurredAt = effectiveAppliedOn
        ? new Date(`${effectiveAppliedOn}T09:00:00Z`)
        : now;

      const appRow = await appRepo.insertApplication(trx, {
        userId,
        companyId: company.id,
        companyNameSnapshot: company.name,
        title: r.title,
        status: r.status,
        source: r.source,
        jobUrl: r.jobUrl,
        jobUrlHash: r.jobUrlHash,
        location: r.location,
        workMode: null,
        employmentType: null,
        salaryMin: r.salaryMin,
        salaryMax: r.salaryMax,
        salaryCurrency: null,
        salaryPeriod: null,
        priority: 2,
        appliedOn: effectiveAppliedOn,
        deadlineOn: null,
        jobDescription: "",
        resumeDocumentId: null,
        coverLetterDocumentId: null,
        closedAt: isClosedStatus(r.status) ? occurredAt : null,
        lastActivityAt: occurredAt,
        importBatchId: batch.id,
      });

      await appRepo.insertStatusEvent(trx, {
        applicationId: appRow.id,
        userId,
        fromStatus: null,
        toStatus: r.status,
        occurredAt,
        note: `Imported from ${input.filename}`,
      });

      await logActivity(trx, {
        userId,
        applicationId: appRow.id,
        kind: "created",
        summary: `Imported ${company.name} — ${r.title}`,
        occurredAt,
      });

      if (r.notes) {
        await appRepo.createNote(trx, userId, appRow.id, r.notes);
      }

      if (plan.upsertFollowupDueAt && plan.upsertFollowupDueAt.getTime() > now.getTime()) {
        await upsertAutoReminder(trx, {
          userId,
          applicationId: appRow.id,
          interviewId: null,
          kind: "follow_up",
          title: `Follow up — ${company.name}`,
          dueAt: plan.upsertFollowupDueAt,
          autoKey: `followup:${appRow.id}`,
        });
      }

      created += 1;
    }

    await trx
      .updateTable("import_batches")
      .set({ row_count: created })
      .where("id", "=", batch.id)
      .execute();

    return { batch_id: batch.id, created, skipped };
  });
}

export async function listImportBatches(ctx: ImportExportContext, userId: string) {
  const rows = await ctx.db
    .selectFrom("import_batches")
    .select(["id", "filename", "row_count", "created_at"])
    .where("user_id", "=", userId)
    .orderBy("created_at", "desc")
    .limit(20)
    .execute();

  return rows.map((r) => ({
    id: r.id,
    filename: r.filename,
    row_count: r.row_count,
    created_at: r.created_at.toISOString(),
  }));
}

export async function undoImportBatch(
  ctx: ImportExportContext,
  userId: string,
  batchId: string,
): Promise<{ deleted_applications: number }> {
  return withTransaction(ctx.db, async (trx) => {
    const batch = await trx
      .selectFrom("import_batches")
      .select(["id"])
      .where("id", "=", batchId)
      .where("user_id", "=", userId)
      .executeTakeFirst();

    if (!batch) {
      throw new AppError(404, "not_found", "Import batch not found.");
    }

    const batchApps = await trx
      .selectFrom("applications")
      .select(["id", "company_id"])
      .where("user_id", "=", userId)
      .where("import_batch_id", "=", batchId)
      .execute();

    const companyIds = [...new Set(batchApps.map((a) => a.company_id))];

    const delRes = await trx
      .deleteFrom("applications")
      .where("user_id", "=", userId)
      .where("import_batch_id", "=", batchId)
      .executeTakeFirst();

    // Remove companies that now have zero remaining applications and zero contacts
    if (companyIds.length > 0) {
      for (const cid of companyIds) {
        const remainingApps = await trx
          .selectFrom("applications")
          .select("id")
          .where("company_id", "=", cid)
          .limit(1)
          .executeTakeFirst();
        const remainingContacts = await trx
          .selectFrom("contacts")
          .select("id")
          .where("company_id", "=", cid)
          .limit(1)
          .executeTakeFirst();
        if (!remainingApps && !remainingContacts) {
          await trx
            .deleteFrom("companies")
            .where("id", "=", cid)
            .where("user_id", "=", userId)
            .execute();
        }
      }
    }

    await trx
      .deleteFrom("import_batches")
      .where("id", "=", batchId)
      .where("user_id", "=", userId)
      .execute();

    return { deleted_applications: Number(delRes.numDeletedRows) };
  });
}

export async function exportJson(
  ctx: ImportExportContext,
  userId: string,
): Promise<JsonExport> {
  const user = await authRepo.findUserByIdForAuth(ctx.db, userId);
  if (!user) throw new AppError(404, "not_found", "User not found.");

  const [
    companies,
    applications,
    statusEvents,
    notes,
    interviews,
    reminders,
    contacts,
    documents,
    tags,
  ] = await Promise.all([
    ctx.db.selectFrom("companies").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("applications").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("status_events").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("notes").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("interviews").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("reminders").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("contacts").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("documents").selectAll().where("user_id", "=", userId).execute(),
    ctx.db.selectFrom("tags").selectAll().where("user_id", "=", userId).execute(),
  ]);

  const appIds = applications.map((a) => a.id);
  const [appContacts, appTags] =
    appIds.length > 0
      ? await Promise.all([
          ctx.db
            .selectFrom("application_contacts")
            .selectAll()
            .where("application_id", "in", appIds)
            .execute(),
          ctx.db
            .selectFrom("application_tags")
            .selectAll()
            .where("application_id", "in", appIds)
            .execute(),
        ])
      : [[], []];

  return {
    schema_version: 1,
    exported_at: ctx.clock.now().toISOString(),
    user: {
      timezone: user.timezone,
      followup_after_days: user.followup_after_days,
      stale_after_days: user.stale_after_days,
      digest_hour: user.digest_hour,
      digest_enabled: user.digest_enabled,
    },
    companies: companies.map((c) => ({
      ...c,
      created_at: c.created_at.toISOString(),
      updated_at: c.updated_at.toISOString(),
    })),
    applications: applications.map((a) => ({
      id: a.id,
      company_id: a.company_id,
      company_name_snapshot: a.company_name_snapshot,
      title: a.title,
      status: a.status,
      source: a.source,
      job_url: a.job_url,
      location: a.location,
      work_mode: a.work_mode,
      employment_type: a.employment_type,
      salary_min: a.salary_min !== null ? Number(a.salary_min) : null,
      salary_max: a.salary_max !== null ? Number(a.salary_max) : null,
      salary_currency: a.salary_currency,
      salary_period: a.salary_period,
      priority: a.priority,
      applied_on: dateColumnToIso(a.applied_on),
      deadline_on: dateColumnToIso(a.deadline_on),
      job_description: a.job_description,
      resume_document_id: a.resume_document_id,
      cover_letter_document_id: a.cover_letter_document_id,
      outcome_reason: a.outcome_reason,
      closed_at: a.closed_at ? a.closed_at.toISOString() : null,
      last_activity_at: a.last_activity_at.toISOString(),
      archived_at: a.archived_at ? a.archived_at.toISOString() : null,
      created_at: a.created_at.toISOString(),
      updated_at: a.updated_at.toISOString(),
    })),
    status_events: statusEvents.map((e) => ({
      ...e,
      occurred_at: e.occurred_at.toISOString(),
      created_at: e.created_at.toISOString(),
    })),
    notes: notes.map((n) => ({
      ...n,
      created_at: n.created_at.toISOString(),
      updated_at: n.updated_at.toISOString(),
    })),
    interviews: interviews.map((i) => ({
      ...i,
      scheduled_at: i.scheduled_at.toISOString(),
      created_at: i.created_at.toISOString(),
      updated_at: i.updated_at.toISOString(),
    })),
    reminders: reminders.map((r) => ({
      ...r,
      due_at: r.due_at.toISOString(),
      done_at: r.done_at ? r.done_at.toISOString() : null,
      dispatched_at: r.dispatched_at ? r.dispatched_at.toISOString() : null,
      telegram_sent_at: r.telegram_sent_at ? r.telegram_sent_at.toISOString() : null,
      created_at: r.created_at.toISOString(),
      updated_at: r.updated_at.toISOString(),
    })),
    contacts: contacts.map((c) => ({
      ...c,
      last_contacted_on: dateColumnToIso(c.last_contacted_on),
      created_at: c.created_at.toISOString(),
      updated_at: c.updated_at.toISOString(),
    })),
    application_contacts: appContacts,
    documents: documents
      .filter((d) => d.upload_status === "ready")
      .map((d) => ({
        id: d.id,
        user_id: d.user_id,
        kind: d.kind,
        label: d.label,
        url: d.url,
        file_name: d.file_name,
        mime_type: d.mime_type,
        size_bytes: d.size_bytes,
        version_note: d.version_note,
        is_default: d.is_default,
        archived_at: d.archived_at ? d.archived_at.toISOString() : null,
        created_at: d.created_at.toISOString(),
      })),
    tags,
    application_tags: appTags,
  };
}

export async function importJsonSnapshot(
  ctx: ImportExportContext,
  userId: string,
  payload: JsonExport,
): Promise<{ imported_applications: number }> {
  return withTransaction(ctx.db, async (trx) => {
    const companyIdMap = new Map<string, string>();
    for (const c of payload.companies) {
      const name = String(c.name ?? "").trim();
      if (!name) continue;
      const existing = await companyRepo.findCompanyByLowerName(trx, userId, name);
      if (existing) {
        companyIdMap.set(String(c.id), existing.id);
      } else {
        const inserted = await trx
          .insertInto("companies")
          .values({
            user_id: userId,
            name,
            website: String(c.website ?? ""),
            careers_url: String(c.careers_url ?? ""),
            location: String(c.location ?? ""),
            notes: String(c.notes ?? ""),
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        companyIdMap.set(String(c.id), inserted.id);
      }
    }

    const docIdMap = new Map<string, string>();
    for (const d of payload.documents) {
      const inserted = await trx
        .insertInto("documents")
        .values({
          user_id: userId,
          kind: String(d.kind ?? "other"),
          label: String(d.label ?? "Document"),
          url: String(d.url ?? ""),
          version_note: String(d.version_note ?? ""),
          is_default: false,
          archived_at: d.archived_at ? new Date(String(d.archived_at)) : null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      docIdMap.set(String(d.id), inserted.id);
    }

    const tagIdMap = new Map<string, string>();
    for (const t of payload.tags) {
      const name = String(t.name ?? "").trim();
      if (!name) continue;
      const existing = await trx
        .selectFrom("tags")
        .select("id")
        .where("user_id", "=", userId)
        .where("name", "=", name)
        .executeTakeFirst();
      if (existing) {
        tagIdMap.set(String(t.id), existing.id);
      } else {
        const inserted = await trx
          .insertInto("tags")
          .values({ user_id: userId, name, color: String(t.color ?? "slate") })
          .returning("id")
          .executeTakeFirstOrThrow();
        tagIdMap.set(String(t.id), inserted.id);
      }
    }

    const appIdMap = new Map<string, string>();
    for (const a of payload.applications) {
      const mappedCompanyId = companyIdMap.get(String(a.company_id));
      if (!mappedCompanyId) continue;
      const jobUrl = String(a.job_url ?? "");
      const inserted = await trx
        .insertInto("applications")
        .values({
          user_id: userId,
          company_id: mappedCompanyId,
          company_name_snapshot: String(a.company_name_snapshot ?? "Company"),
          title: String(a.title ?? "Role"),
          status: String(a.status ?? "applied"),
          source: String(a.source ?? "other"),
          job_url: jobUrl,
          job_url_hash: jobUrl ? computeJobUrlHash(jobUrl) : null,
          location: String(a.location ?? ""),
          work_mode: (a.work_mode as string | null) ?? null,
          employment_type: (a.employment_type as string | null) ?? null,
          salary_min: a.salary_min != null ? Number(a.salary_min) : null,
          salary_max: a.salary_max != null ? Number(a.salary_max) : null,
          salary_currency: (a.salary_currency as string | null) ?? null,
          salary_period: (a.salary_period as string | null) ?? null,
          priority: Number(a.priority ?? 2),
          applied_on: (a.applied_on as unknown as Date | null) ?? null,
          deadline_on: (a.deadline_on as unknown as Date | null) ?? null,
          job_description: String(a.job_description ?? ""),
          resume_document_id: a.resume_document_id
            ? docIdMap.get(String(a.resume_document_id)) ?? null
            : null,
          cover_letter_document_id: a.cover_letter_document_id
            ? docIdMap.get(String(a.cover_letter_document_id)) ?? null
            : null,
          outcome_reason: String(a.outcome_reason ?? ""),
          closed_at: a.closed_at ? new Date(String(a.closed_at)) : null,
          last_activity_at: a.last_activity_at
            ? new Date(String(a.last_activity_at))
            : ctx.clock.now(),
          archived_at: a.archived_at ? new Date(String(a.archived_at)) : null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      appIdMap.set(String(a.id), inserted.id);
    }

    for (const ev of payload.status_events) {
      const mappedAppId = appIdMap.get(String(ev.application_id));
      if (!mappedAppId) continue;
      await trx
        .insertInto("status_events")
        .values({
          application_id: mappedAppId,
          user_id: userId,
          from_status: ev.from_status ? String(ev.from_status) : null,
          to_status: String(ev.to_status),
          occurred_at: new Date(String(ev.occurred_at)),
          note: String(ev.note ?? ""),
        })
        .execute();
    }

    for (const n of payload.notes) {
      const mappedAppId = appIdMap.get(String(n.application_id));
      if (!mappedAppId) continue;
      await trx
        .insertInto("notes")
        .values({
          application_id: mappedAppId,
          user_id: userId,
          body: String(n.body ?? ""),
        })
        .execute();
    }

    for (const at of payload.application_tags) {
      const mappedAppId = appIdMap.get(String(at.application_id));
      const mappedTagId = tagIdMap.get(String(at.tag_id));
      if (!mappedAppId || !mappedTagId) continue;
      await trx
        .insertInto("application_tags")
        .values({ application_id: mappedAppId, tag_id: mappedTagId })
        .onConflict((oc) => oc.doNothing())
        .execute();
    }

    return { imported_applications: appIdMap.size };
  });
}

export async function exportCsv(ctx: ImportExportContext, userId: string): Promise<string> {
  const rows = await ctx.db
    .selectFrom("applications as a")
    .select([
      "a.company_name_snapshot",
      "a.title",
      "a.status",
      "a.source",
      "a.applied_on",
      "a.deadline_on",
      "a.location",
      "a.work_mode",
      "a.salary_min",
      "a.salary_max",
      "a.salary_currency",
      "a.salary_period",
      "a.job_url",
      "a.last_activity_at",
      "a.archived_at",
    ])
    .where("a.user_id", "=", userId)
    .orderBy("a.created_at", "desc")
    .execute();

  const headers = [
    "company",
    "title",
    "status",
    "source",
    "applied_on",
    "deadline_on",
    "location",
    "work_mode",
    "salary_min",
    "salary_max",
    "salary_currency",
    "salary_period",
    "job_url",
    "last_activity_at",
    "archived_at",
  ];

  const lines = [headers.join(",")];
  for (const r of rows) {
    const cells = [
      r.company_name_snapshot,
      r.title,
      r.status,
      r.source,
      dateColumnToIso(r.applied_on) ?? "",
      dateColumnToIso(r.deadline_on) ?? "",
      r.location,
      r.work_mode ?? "",
      r.salary_min ?? "",
      r.salary_max ?? "",
      r.salary_currency ?? "",
      r.salary_period ?? "",
      r.job_url,
      r.last_activity_at.toISOString(),
      r.archived_at ? r.archived_at.toISOString() : "",
    ].map((v) => escapeCsvCell(String(v)));
    lines.push(cells.join(","));
  }
  return lines.join("\n");
}
