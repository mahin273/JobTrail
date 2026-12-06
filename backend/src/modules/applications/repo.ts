import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

export interface ApplicationListFilters {
  statuses?: string[];
  q?: string;
  source?: string;
  priority?: number;
  company_id?: string;
  tag?: string;
  applied_from?: string;
  applied_to?: string;
  has_interview?: boolean;
  stale?: boolean;
  staleAfterDays?: number;
  archived: "exclude" | "only" | "include";
  sort: string;
  limit: number;
  offset: number;
}

const SORT_ALLOWLIST: Record<string, { col: string; dir: "asc" | "desc" }> = {
  updated_at: { col: "a.updated_at", dir: "asc" },
  "-updated_at": { col: "a.updated_at", dir: "desc" },
  applied_on: { col: "a.applied_on", dir: "asc" },
  "-applied_on": { col: "a.applied_on", dir: "desc" },
  company: { col: "a.company_name_snapshot", dir: "asc" },
  "-company": { col: "a.company_name_snapshot", dir: "desc" },
  priority: { col: "a.priority", dir: "asc" },
  "-priority": { col: "a.priority", dir: "desc" },
  deadline_on: { col: "a.deadline_on", dir: "asc" },
  "-deadline_on": { col: "a.deadline_on", dir: "desc" },
};

export function isValidApplicationSort(sort: string): boolean {
  return sort in SORT_ALLOWLIST;
}

export async function listApplications(
  db: DbClient,
  userId: string,
  filters: ApplicationListFilters,
) {
  let query = db
    .selectFrom("applications as a")
    .innerJoin("companies as c", "c.id", "a.company_id")
    .where("a.user_id", "=", userId);

  if (filters.archived === "exclude") {
    query = query.where("a.archived_at", "is", null);
  } else if (filters.archived === "only") {
    query = query.where("a.archived_at", "is not", null);
  }

  if (filters.statuses && filters.statuses.length > 0) {
    query = query.where("a.status", "in", filters.statuses);
  }

  if (filters.source) {
    query = query.where("a.source", "=", filters.source);
  }

  if (filters.priority !== undefined) {
    query = query.where("a.priority", "=", filters.priority);
  }

  if (filters.company_id) {
    query = query.where("a.company_id", "=", filters.company_id);
  }

  if (filters.applied_from) {
    query = query.where("a.applied_on", ">=", filters.applied_from as unknown as Date);
  }

  if (filters.applied_to) {
    query = query.where("a.applied_on", "<=", filters.applied_to as unknown as Date);
  }

  if (filters.tag) {
    const tagVal = filters.tag;
    query = query.where((eb) =>
      eb.exists(
        eb
          .selectFrom("application_tags as at")
          .innerJoin("tags as t", "t.id", "at.tag_id")
          .select(sql<number>`1`.as("one"))
          .whereRef("at.application_id", "=", "a.id")
          .where("t.user_id", "=", userId)
          .where("t.name", "=", tagVal),
      ),
    );
  }

  if (filters.has_interview !== undefined) {
    query = query.where((eb) => {
      const sub = eb
        .selectFrom("interviews as iv")
        .select(sql<number>`1`.as("one"))
        .whereRef("iv.application_id", "=", "a.id")
        .where("iv.user_id", "=", userId);
      return filters.has_interview ? eb.exists(sub) : eb.not(eb.exists(sub));
    });
  }

  if (filters.stale) {
    const days = filters.staleAfterDays ?? 21;
    query = query
      .where("a.status", "in", ["applied", "screening", "assessment", "interviewing"])
      .where(sql<boolean>`a.last_activity_at < now() - make_interval(days => ${days})`);
  }

  if (filters.q && filters.q.trim().length > 0) {
    const rawQ = filters.q.trim();
    const likePattern = `%${rawQ}%`;
    query = query.where((eb) =>
      eb.or([
        sql<boolean>`a.search @@ websearch_to_tsquery('english', ${rawQ})`,
        eb("a.company_name_snapshot", "ilike", likePattern),
        eb("a.title", "ilike", likePattern),
        eb("a.location", "ilike", likePattern),
      ]),
    );
  }

  const countRow = await query
    .select(sql<string>`count(*)`.as("total"))
    .executeTakeFirst();
  const total = Number(countRow?.total ?? 0);

  const sortSpec = SORT_ALLOWLIST[filters.sort] ?? SORT_ALLOWLIST["-updated_at"]!;

  const rows = await query
    .select([
      "a.id",
      "a.company_id",
      "c.name as company_live_name",
      "a.company_name_snapshot",
      "a.title",
      "a.status",
      "a.source",
      "a.job_url",
      "a.location",
      "a.work_mode",
      "a.employment_type",
      "a.salary_min",
      "a.salary_max",
      "a.salary_currency",
      "a.salary_period",
      "a.priority",
      "a.applied_on",
      "a.deadline_on",
      "a.resume_document_id",
      "a.cover_letter_document_id",
      "a.outcome_reason",
      "a.closed_at",
      "a.last_activity_at",
      "a.archived_at",
      "a.created_at",
      "a.updated_at",
    ])
    .orderBy(sql.ref(sortSpec.col), sortSpec.dir)
    .orderBy("a.id", "asc")
    .limit(filters.limit)
    .offset(filters.offset)
    .execute();

  return { rows, total };
}

export async function findTagsForApplications(
  db: DbClient,
  userId: string,
  appIds: string[],
) {
  if (appIds.length === 0) return [];
  return db
    .selectFrom("application_tags as at")
    .innerJoin("tags as t", "t.id", "at.tag_id")
    .select(["at.application_id", "t.id", "t.name", "t.color"])
    .where("t.user_id", "=", userId)
    .where("at.application_id", "in", appIds)
    .orderBy("t.name", "asc")
    .execute();
}

export async function findNextOpenRemindersForApplications(
  db: DbClient,
  userId: string,
  appIds: string[],
) {
  if (appIds.length === 0) return [];
  return db
    .selectFrom("reminders")
    .select(["id", "application_id", "kind", "title", "due_at"])
    .where("user_id", "=", userId)
    .where("application_id", "in", appIds)
    .where("done_at", "is", null)
    .orderBy("due_at", "asc")
    .execute();
}

export async function findApplicationById(db: DbClient, userId: string, id: string) {
  return db
    .selectFrom("applications as a")
    .innerJoin("companies as c", "c.id", "a.company_id")
    .select([
      "a.id",
      "a.user_id",
      "a.company_id",
      "c.name as company_live_name",
      "a.company_name_snapshot",
      "a.title",
      "a.status",
      "a.source",
      "a.job_url",
      "a.job_url_hash",
      "a.location",
      "a.work_mode",
      "a.employment_type",
      "a.salary_min",
      "a.salary_max",
      "a.salary_currency",
      "a.salary_period",
      "a.priority",
      "a.applied_on",
      "a.deadline_on",
      "a.job_description",
      "a.resume_document_id",
      "a.cover_letter_document_id",
      "a.outcome_reason",
      "a.closed_at",
      "a.last_activity_at",
      "a.archived_at",
      "a.created_at",
      "a.updated_at",
    ])
    .where("a.id", "=", id)
    .where("a.user_id", "=", userId)
    .executeTakeFirst();
}

export async function findApplicationForUpdate(db: DbClient, userId: string, id: string) {
  return db
    .selectFrom("applications")
    .selectAll()
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .forUpdate()
    .executeTakeFirst();
}

export async function verifyOwnedDocumentIds(
  db: DbClient,
  userId: string,
  docIds: string[],
): Promise<boolean> {
  const unique = [...new Set(docIds)];
  if (unique.length === 0) return true;
  const rows = await db
    .selectFrom("documents")
    .select("id")
    .where("user_id", "=", userId)
    .where("upload_status", "=", "ready")
    .where("id", "in", unique)
    .execute();
  return rows.length === unique.length;
}

export async function findDocumentSummariesByIds(
  db: DbClient,
  userId: string,
  docIds: string[],
) {
  if (docIds.length === 0) return [];
  return db
    .selectFrom("documents")
    .select(["id", "label", "url", "storage_key", "file_name"])
    .where("user_id", "=", userId)
    .where("id", "in", docIds)
    .execute();
}

export async function insertApplication(
  db: DbClient,
  input: {
    userId: string;
    companyId: string;
    companyNameSnapshot: string;
    title: string;
    status: string;
    source: string;
    jobUrl: string;
    jobUrlHash: Buffer | null;
    location: string;
    workMode: string | null;
    employmentType: string | null;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string | null;
    salaryPeriod: string | null;
    priority: number;
    appliedOn: string | null;
    deadlineOn: string | null;
    jobDescription: string;
    resumeDocumentId: string | null;
    coverLetterDocumentId: string | null;
    closedAt: Date | null;
    lastActivityAt: Date;
    importBatchId?: string | null;
  },
) {
  return db
    .insertInto("applications")
    .values({
      user_id: input.userId,
      company_id: input.companyId,
      company_name_snapshot: input.companyNameSnapshot,
      title: input.title,
      status: input.status,
      source: input.source,
      job_url: input.jobUrl,
      job_url_hash: input.jobUrlHash,
      location: input.location,
      work_mode: input.workMode,
      employment_type: input.employmentType,
      salary_min: input.salaryMin,
      salary_max: input.salaryMax,
      salary_currency: input.salaryCurrency,
      salary_period: input.salaryPeriod,
      priority: input.priority,
      applied_on: input.appliedOn as unknown as Date | null,
      deadline_on: input.deadlineOn as unknown as Date | null,
      job_description: input.jobDescription,
      resume_document_id: input.resumeDocumentId,
      cover_letter_document_id: input.coverLetterDocumentId,
      closed_at: input.closedAt,
      last_activity_at: input.lastActivityAt,
      import_batch_id: input.importBatchId ?? null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function insertStatusEvent(
  db: DbClient,
  input: {
    applicationId: string;
    userId: string;
    fromStatus: string | null;
    toStatus: string;
    occurredAt: Date;
    note: string;
  },
) {
  return db
    .insertInto("status_events")
    .values({
      application_id: input.applicationId,
      user_id: input.userId,
      from_status: input.fromStatus,
      to_status: input.toStatus,
      occurred_at: input.occurredAt,
      note: input.note,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function replaceApplicationTags(
  db: DbClient,
  applicationId: string,
  tagIds: string[],
): Promise<void> {
  await db
    .deleteFrom("application_tags")
    .where("application_id", "=", applicationId)
    .execute();

  if (tagIds.length > 0) {
    const unique = [...new Set(tagIds)];
    await db
      .insertInto("application_tags")
      .values(unique.map((tagId) => ({ application_id: applicationId, tag_id: tagId })))
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
}

export async function updateApplicationFields(
  db: DbClient,
  userId: string,
  id: string,
  patch: Record<string, unknown>,
) {
  return db
    .updateTable("applications")
    .set(patch)
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .returningAll()
    .executeTakeFirst();
}

export async function deleteApplicationById(
  db: DbClient,
  userId: string,
  id: string,
): Promise<boolean> {
  const res = await db
    .deleteFrom("applications")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
}

export async function listApplicationTimeline(db: DbClient, userId: string, applicationId: string) {
  const [statusEvents, activities] = await Promise.all([
    db
      .selectFrom("status_events")
      .select(["id", "from_status", "to_status", "occurred_at", "note"])
      .where("user_id", "=", userId)
      .where("application_id", "=", applicationId)
      .execute(),
    db
      .selectFrom("activities")
      .select(["id", "kind", "summary", "occurred_at"])
      .where("user_id", "=", userId)
      .where("application_id", "=", applicationId)
      .execute(),
  ]);

  const merged = [
    ...statusEvents.map((e) => ({
      id: `status-${e.id}`,
      type: "status" as const,
      kind: "status_changed",
      from_status: e.from_status,
      to_status: e.to_status,
      summary: e.from_status
        ? `Moved from ${e.from_status} to ${e.to_status}`
        : `Created as ${e.to_status}`,
      note: e.note,
      occurred_at: e.occurred_at.toISOString(),
      _ts: e.occurred_at.getTime(),
    })),
    ...activities.map((a) => ({
      id: `activity-${a.id}`,
      type: "activity" as const,
      kind: a.kind,
      summary: a.summary,
      occurred_at: a.occurred_at.toISOString(),
      _ts: a.occurred_at.getTime(),
    })),
  ];

  merged.sort((a, b) => b._ts - a._ts);
  return merged.map(({ _ts: _, ...rest }) => rest);
}

export async function listApplicationNotes(db: DbClient, userId: string, applicationId: string) {
  return db
    .selectFrom("notes")
    .select(["id", "application_id", "body", "created_at", "updated_at"])
    .where("user_id", "=", userId)
    .where("application_id", "=", applicationId)
    .orderBy("created_at", "desc")
    .execute();
}

export async function createNote(
  db: DbClient,
  userId: string,
  applicationId: string,
  body: string,
) {
  return db
    .insertInto("notes")
    .values({ user_id: userId, application_id: applicationId, body })
    .returning(["id", "application_id", "body", "created_at", "updated_at"])
    .executeTakeFirstOrThrow();
}

export async function updateNote(db: DbClient, userId: string, noteId: string, body: string) {
  return db
    .updateTable("notes")
    .set({ body })
    .where("id", "=", noteId)
    .where("user_id", "=", userId)
    .returning(["id", "application_id", "body", "created_at", "updated_at"])
    .executeTakeFirst();
}

export async function deleteNote(db: DbClient, userId: string, noteId: string): Promise<boolean> {
  const res = await db
    .deleteFrom("notes")
    .where("id", "=", noteId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
}

export async function listApplicationContacts(db: DbClient, userId: string, applicationId: string) {
  return db
    .selectFrom("application_contacts as ac")
    .innerJoin("contacts as c", "c.id", "ac.contact_id")
    .select(["c.id", "c.name", "c.role_title", "c.email", "ac.relationship"])
    .where("ac.application_id", "=", applicationId)
    .where("c.user_id", "=", userId)
    .orderBy("c.name", "asc")
    .execute();
}

export async function listApplicationInterviews(db: DbClient, userId: string, applicationId: string) {
  return db
    .selectFrom("interviews")
    .selectAll()
    .where("user_id", "=", userId)
    .where("application_id", "=", applicationId)
    .orderBy("scheduled_at", "asc")
    .execute();
}

export async function listApplicationReminders(db: DbClient, userId: string, applicationId: string) {
  return db
    .selectFrom("reminders")
    .selectAll()
    .where("user_id", "=", userId)
    .where("application_id", "=", applicationId)
    .orderBy("due_at", "asc")
    .execute();
}
