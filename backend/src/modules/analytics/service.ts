import { ACTIVE_STATUSES, type AnalyticsSummary } from "@jobtrail/contracts";
import { sql } from "kysely";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { dateColumnToIso } from "../../clock/timezone.js";
import type { DB } from "../../db/types.js";
import { computeMedian, FUNNEL_STAGES, isoWeekBucket, RESPONSE_STATUSES, safeRate } from "./math.js";

const ACTIVE_SET = new Set<string>(ACTIVE_STATUSES);

export function resolveAnalyticsRange(
  clock: Clock,
  fromParam?: string,
  toParam?: string,
): { fromDate: Date; toDate: Date; fromIso: string; toIso: string } {
  const now = clock.now();
  const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : now;
  const fromDate = fromParam
    ? new Date(`${fromParam}T00:00:00.000Z`)
    : new Date(toDate.getTime() - 90 * 24 * 60 * 60 * 1000);
  return {
    fromDate,
    toDate,
    fromIso: fromDate.toISOString().slice(0, 10),
    toIso: toDate.toISOString().slice(0, 10),
  };
}

interface CohortApp {
  id: string;
  source: string;
  resume_document_id: string | null;
  resume_label: string;
  applied_on: string | null;
  applied_event_at: Date;
  first_response_at: Date | null;
  reached_interviewing: boolean;
  reached_offer: boolean;
}

async function loadAppliedCohort(
  db: Kysely<DB>,
  userId: string,
  fromDate: Date,
  toDate: Date,
): Promise<CohortApp[]> {
  // All applied events for this user in range
  const appliedEvents = await db
    .selectFrom("status_events as se")
    .innerJoin("applications as a", "a.id", "se.application_id")
    .leftJoin("documents as d", "d.id", "a.resume_document_id")
    .select([
      "a.id",
      "a.source",
      "a.resume_document_id",
      "d.label as resume_label",
      "a.applied_on",
      sql<Date>`min(se.occurred_at)`.as("applied_event_at"),
    ])
    .where("se.user_id", "=", userId)
    .where("se.to_status", "=", "applied")
    .where("se.occurred_at", ">=", fromDate)
    .where("se.occurred_at", "<=", toDate)
    .groupBy(["a.id", "a.source", "a.resume_document_id", "d.label", "a.applied_on"])
    .execute();

  if (appliedEvents.length === 0) return [];

  const appIds = appliedEvents.map((a) => a.id);
  const allEvents = await db
    .selectFrom("status_events")
    .select(["application_id", "to_status", "occurred_at"])
    .where("user_id", "=", userId)
    .where("application_id", "in", appIds)
    .orderBy("occurred_at", "asc")
    .execute();

  const eventsByApp = new Map<string, Array<{ to_status: string; occurred_at: Date }>>();
  for (const ev of allEvents) {
    const list = eventsByApp.get(ev.application_id) ?? [];
    list.push({ to_status: ev.to_status, occurred_at: ev.occurred_at });
    eventsByApp.set(ev.application_id, list);
  }

  return appliedEvents.map((app) => {
    const evs = eventsByApp.get(app.id) ?? [];
    const appliedAtMs = app.applied_event_at.getTime();
    let firstResponseAt: Date | null = null;
    let reachedInterviewing = false;
    let reachedOffer = false;

    for (const ev of evs) {
      if (ev.occurred_at.getTime() < appliedAtMs) continue;
      if (RESPONSE_STATUSES.has(ev.to_status)) {
        if (!firstResponseAt || ev.occurred_at.getTime() < firstResponseAt.getTime()) {
          firstResponseAt = ev.occurred_at;
        }
      }
      if (ev.to_status === "interviewing") reachedInterviewing = true;
      if (ev.to_status === "offer") reachedOffer = true;
    }

    return {
      id: app.id,
      source: app.source,
      resume_document_id: app.resume_document_id,
      resume_label: app.resume_label ?? "Unspecified",
      applied_on: dateColumnToIso(app.applied_on),
      applied_event_at: app.applied_event_at,
      first_response_at: firstResponseAt,
      reached_interviewing: reachedInterviewing,
      reached_offer: reachedOffer,
    };
  });
}

export async function getAnalyticsSummary(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  fromParam?: string,
  toParam?: string,
): Promise<AnalyticsSummary> {
  const { fromDate, toDate, fromIso, toIso } = resolveAnalyticsRange(clock, fromParam, toParam);

  const [cohort, activeRows] = await Promise.all([
    loadAppliedCohort(db, userId, fromDate, toDate),
    db
      .selectFrom("applications")
      .select(["status"])
      .where("user_id", "=", userId)
      .where("archived_at", "is", null)
      .execute(),
  ]);

  const active = activeRows.filter((r) => ACTIVE_SET.has(r.status)).length;
  const applied = cohort.length;
  const responses = cohort.filter((c) => c.first_response_at !== null).length;
  const interviews = cohort.filter((c) => c.reached_interviewing).length;
  const offers = cohort.filter((c) => c.reached_offer).length;

  const responseDays: number[] = [];
  for (const c of cohort) {
    if (!c.first_response_at) continue;
    const baseMs = c.applied_on
      ? new Date(`${c.applied_on}T00:00:00Z`).getTime()
      : c.applied_event_at.getTime();
    const diffDays = Math.max(
      0,
      Math.round((c.first_response_at.getTime() - baseMs) / (1000 * 60 * 60 * 24)),
    );
    responseDays.push(diffDays);
  }

  return {
    range: { from: fromIso, to: toIso },
    applied,
    active,
    responses,
    interviews,
    offers,
    response_rate: safeRate(responses, applied),
    interview_rate: safeRate(interviews, applied),
    offer_rate: safeRate(offers, applied),
    median_days_to_first_response: computeMedian(responseDays),
  };
}

export async function getAnalyticsFunnel(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  fromParam?: string,
  toParam?: string,
) {
  const { fromDate, toDate } = resolveAnalyticsRange(clock, fromParam, toParam);

  const rows = await db
    .selectFrom("status_events")
    .select([
      "to_status",
      sql<string>`count(distinct application_id)`.as("reached"),
    ])
    .where("user_id", "=", userId)
    .where("occurred_at", ">=", fromDate)
    .where("occurred_at", "<=", toDate)
    .where("to_status", "in", [...FUNNEL_STAGES])
    .groupBy("to_status")
    .execute();

  const map = new Map(rows.map((r) => [r.to_status, Number(r.reached)]));
  return FUNNEL_STAGES.map((stage) => ({
    stage,
    reached: map.get(stage) ?? 0,
  }));
}

export async function getAnalyticsTimeseries(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  fromParam?: string,
  toParam?: string,
) {
  const { fromDate, toDate } = resolveAnalyticsRange(clock, fromParam, toParam);
  const cohort = await loadAppliedCohort(db, userId, fromDate, toDate);

  const buckets = new Map<string, { applied: number; responses: number }>();

  for (const item of cohort) {
    const appliedBucket = isoWeekBucket(
      item.applied_on ? new Date(`${item.applied_on}T00:00:00Z`) : item.applied_event_at,
    );
    const entry = buckets.get(appliedBucket) ?? { applied: 0, responses: 0 };
    entry.applied += 1;
    buckets.set(appliedBucket, entry);

    if (item.first_response_at) {
      const respBucket = isoWeekBucket(item.first_response_at);
      const rEntry = buckets.get(respBucket) ?? { applied: 0, responses: 0 };
      rEntry.responses += 1;
      buckets.set(respBucket, rEntry);
    }
  }

  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([bucket, counts]) => ({
      bucket,
      applied: counts.applied,
      responses: counts.responses,
    }));
}

export async function getAnalyticsSources(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  fromParam?: string,
  toParam?: string,
) {
  const { fromDate, toDate } = resolveAnalyticsRange(clock, fromParam, toParam);
  const cohort = await loadAppliedCohort(db, userId, fromDate, toDate);

  const groups = new Map<string, { applied: number; responses: number; interviews: number }>();
  for (const item of cohort) {
    const g = groups.get(item.source) ?? { applied: 0, responses: 0, interviews: 0 };
    g.applied += 1;
    if (item.first_response_at) g.responses += 1;
    if (item.reached_interviewing) g.interviews += 1;
    groups.set(item.source, g);
  }

  return [...groups.entries()]
    .sort((a, b) => b[1].applied - a[1].applied)
    .map(([source, g]) => ({
      source,
      applied: g.applied,
      responses: g.responses,
      interviews: g.interviews,
      response_rate: safeRate(g.responses, g.applied),
      interview_rate: safeRate(g.interviews, g.applied),
    }));
}

export async function getAnalyticsResumes(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  fromParam?: string,
  toParam?: string,
) {
  const { fromDate, toDate } = resolveAnalyticsRange(clock, fromParam, toParam);
  const cohort = await loadAppliedCohort(db, userId, fromDate, toDate);

  const groups = new Map<
    string,
    { id: string | null; label: string; applied: number; responses: number; interviews: number }
  >();
  for (const item of cohort) {
    const key = item.resume_document_id ?? "__none__";
    const g = groups.get(key) ?? {
      id: item.resume_document_id,
      label: item.resume_label,
      applied: 0,
      responses: 0,
      interviews: 0,
    };
    g.applied += 1;
    if (item.first_response_at) g.responses += 1;
    if (item.reached_interviewing) g.interviews += 1;
    groups.set(key, g);
  }

  return [...groups.values()]
    .sort((a, b) => b.applied - a.applied)
    .map((g) => ({
      resume_document_id: g.id,
      label: g.label,
      applied: g.applied,
      responses: g.responses,
      interviews: g.interviews,
      response_rate: safeRate(g.responses, g.applied),
      interview_rate: safeRate(g.interviews, g.applied),
    }));
}
