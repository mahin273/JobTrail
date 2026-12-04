import crypto from "node:crypto";
import { sql } from "kysely";
import type { DuplicateMatch } from "@jobtrail/contracts";
import { dateColumnToIso } from "../../clock/timezone.js";
import type { DbClient } from "../../db/pool.js";

const STRIPPED_PARAMS = new Set([
  "gclid",
  "fbclid",
  "ref",
  "refid",
  "trackingid",
  "trk",
]);

export function normalizeJobUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  const url = new URL(trimmed);

  url.protocol = url.protocol.toLowerCase();
  url.hostname = url.hostname.toLowerCase();
  url.hash = "";

  // Canonicalize LinkedIn job view URLs: /jobs/view/<id>
  if (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com")) {
    const match = url.pathname.match(/\/jobs\/view\/(\d+)/);
    if (match?.[1]) {
      return `https://www.linkedin.com/jobs/view/${match[1]}`;
    }
  }

  // Filter tracking parameters and sort remaining query params
  const kept: Array<[string, string]> = [];
  for (const [k, v] of url.searchParams.entries()) {
    const lowerKey = k.toLowerCase();
    if (lowerKey.startsWith("utm_") || STRIPPED_PARAMS.has(lowerKey)) continue;
    kept.push([k, v]);
  }
  kept.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));

  const params = new URLSearchParams();
  for (const [k, v] of kept) {
    params.append(k, v);
  }
  url.search = params.toString();

  // Strip trailing slash from pathname
  if (url.pathname.length > 1) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  } else if (url.pathname === "/") {
    url.pathname = "";
  }

  // Reconstruct without trailing slash after host if path is empty
  const origin = `${url.protocol}//${url.host}`;
  const path = url.pathname === "/" ? "" : url.pathname;
  const search = url.search;
  return `${origin}${path}${search}`;
}

export function computeJobUrlHash(rawUrl: string): Buffer | null {
  const normalized = normalizeJobUrl(rawUrl);
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized, "utf8").digest();
}

export async function findDuplicateApplications(
  db: DbClient,
  userId: string,
  input: {
    job_url?: string;
    company?: string;
    company_id?: string;
    title?: string;
    excludeApplicationId?: string;
  },
): Promise<DuplicateMatch[]> {
  const matches: DuplicateMatch[] = [];
  const seenIds = new Set<string>();

  const urlHash = input.job_url ? computeJobUrlHash(input.job_url) : null;
  if (urlHash) {
    let q = db
      .selectFrom("applications")
      .select(["id", "title", "company_name_snapshot", "applied_on"])
      .where("user_id", "=", userId)
      .where("job_url_hash", "=", urlHash);
    if (input.excludeApplicationId) {
      q = q.where("id", "!=", input.excludeApplicationId);
    }
    const urlRows = await q.orderBy("created_at", "desc").limit(5).execute();
    for (const r of urlRows) {
      seenIds.add(r.id);
      matches.push({
        id: r.id,
        reason: "same_url",
        title: r.title,
        company: r.company_name_snapshot,
        applied_on: dateColumnToIso(r.applied_on),
      });
    }
  }

  if (input.title && input.title.trim().length > 0 && (input.company || input.company_id)) {
    const title = input.title.trim();
    let q = db
      .selectFrom("applications as a")
      .innerJoin("companies as c", "c.id", "a.company_id")
      .select(["a.id", "a.title", "a.company_name_snapshot", "a.applied_on"])
      .where("a.user_id", "=", userId)
      .where("a.created_at", ">=", sql<Date>`now() - interval '60 days'`)
      .where(sql<boolean>`similarity(lower(a.title), lower(${title})) > 0.6`);

    if (input.company_id) {
      q = q.where("a.company_id", "=", input.company_id);
    } else if (input.company) {
      const compName = input.company.trim();
      q = q.where(sql<boolean>`lower(c.name) = lower(${compName})`);
    }
    if (input.excludeApplicationId) {
      q = q.where("a.id", "!=", input.excludeApplicationId);
    }

    const simRows = await q.orderBy("a.created_at", "desc").limit(5).execute();
    for (const r of simRows) {
      if (seenIds.has(r.id)) continue;
      seenIds.add(r.id);
      matches.push({
        id: r.id,
        reason: "possible_duplicate",
        title: r.title,
        company: r.company_name_snapshot,
        applied_on: dateColumnToIso(r.applied_on),
      });
    }
  }

  return matches;
}
