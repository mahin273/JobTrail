import type { ApplicationSummary, Interview } from "@jobtrail/contracts";

const ACTIVE_INTERVIEW_OR_LATER = new Set(["interviewing", "offer", "accepted"]);

export interface FunnelStepRow {
  stage: string;
  reached: number;
  conversionPct: number | null;
}

export function buildFunnelWithRates(
  items: Array<{ stage: string; reached: number }>,
): FunnelStepRow[] {
  return items.map((item, idx) => {
    if (idx === 0) return { ...item, conversionPct: item.reached > 0 ? 100 : null };
    const prev = items[idx - 1]?.reached ?? 0;
    const conversionPct = prev > 0 ? Math.round((item.reached / prev) * 100) : null;
    return { ...item, conversionPct };
  });
}

export interface StatusDistributionRow {
  status: string;
  label: string;
  count: number;
  color: string;
}

const STATUS_COLORS: Record<string, string> = {
  wishlist: "#71717A",
  applied: "#38BDF8",
  screening: "#22D3EE",
  assessment: "#A78BFA",
  interviewing: "#FBBF24",
  offer: "#34D399",
  accepted: "#10B981",
  rejected: "#F87171",
  withdrawn: "#FB923C",
  ghosted: "#52525B",
};

export function buildStatusDistribution(apps: ApplicationSummary[]): StatusDistributionRow[] {
  const counts = new Map<string, number>();
  for (const app of apps) {
    if (app.archived_at) continue;
    counts.set(app.status, (counts.get(app.status) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([status, count]) => ({
      status,
      label: status.charAt(0).toUpperCase() + status.slice(1),
      count,
      color: STATUS_COLORS[status] ?? "#A1A1AA",
    }))
    .sort((a, b) => b.count - a.count);
}

export interface WorkModeRow {
  mode: string;
  count: number;
  color: string;
}

export function buildWorkModeBreakdown(apps: ApplicationSummary[]): WorkModeRow[] {
  const map = new Map<string, number>();
  for (const app of apps) {
    if (app.archived_at) continue;
    const key = app.work_mode ?? "unspecified";
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  const palette: Record<string, string> = {
    remote: "#FAFAFA",
    hybrid: "#A1A1AA",
    onsite: "#52525B",
    unspecified: "#27272A",
  };
  const labels: Record<string, string> = {
    remote: "Remote",
    hybrid: "Hybrid",
    onsite: "Onsite",
    unspecified: "Unspecified",
  };
  return ["remote", "hybrid", "onsite", "unspecified"]
    .map((key) => ({
      mode: labels[key] ?? key,
      count: map.get(key) ?? 0,
      color: palette[key] ?? "#71717A",
    }))
    .filter((row) => row.count > 0);
}

export interface PriorityRow {
  priority: string;
  count: number;
  interviewingOrLater: number;
}

export function buildPriorityBreakdown(apps: ApplicationSummary[]): PriorityRow[] {
  const tiers: Array<{ level: number; label: string }> = [
    { level: 1, label: "P1 · High" },
    { level: 2, label: "P2 · Medium" },
    { level: 3, label: "P3 · Low" },
  ];
  return tiers.map(({ level, label }) => {
    const subset = apps.filter((a) => !a.archived_at && a.priority === level);
    const interviewingOrLater = subset.filter((a) => ACTIVE_INTERVIEW_OR_LATER.has(a.status)).length;
    return {
      priority: label,
      count: subset.length,
      interviewingOrLater,
    };
  });
}

export interface InterviewKindRow {
  kind: string;
  total: number;
  passed: number;
  pending: number;
  failed: number;
}

export function buildInterviewBreakdown(interviews: Interview[]): InterviewKindRow[] {
  const map = new Map<string, InterviewKindRow>();
  for (const iv of interviews) {
    const label = iv.kind.replace(/_/g, " ");
    const cur = map.get(label) ?? {
      kind: label,
      total: 0,
      passed: 0,
      pending: 0,
      failed: 0,
    };
    cur.total += 1;
    if (iv.outcome === "passed") cur.passed += 1;
    else if (iv.outcome === "failed") cur.failed += 1;
    else cur.pending += 1;
    map.set(label, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface WeekdayCadenceRow {
  day: string;
  applied: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function buildWeekdayCadence(apps: ApplicationSummary[]): WeekdayCadenceRow[] {
  const counts = new Array<number>(7).fill(0);
  for (const app of apps) {
    if (app.archived_at) continue;
    const raw = app.applied_on ? `${app.applied_on}T12:00:00` : app.created_at;
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) continue;
    const idx = dt.getDay();
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return WEEKDAYS.map((day, idx) => ({
    day,
    applied: counts[idx] ?? 0,
  }));
}

export interface TagBreakdownRow {
  tag: string;
  count: number;
  interviews: number;
}

export function buildTopTagsBreakdown(apps: ApplicationSummary[], limit = 8): TagBreakdownRow[] {
  const map = new Map<string, TagBreakdownRow>();
  for (const app of apps) {
    if (app.archived_at) continue;
    const reachedInterview = ACTIVE_INTERVIEW_OR_LATER.has(app.status);
    for (const tag of app.tags) {
      const cur = map.get(tag.name) ?? { tag: `#${tag.name}`, count: 0, interviews: 0 };
      cur.count += 1;
      if (reachedInterview) cur.interviews += 1;
      map.set(tag.name, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export function filterAppsByRange(
  apps: ApplicationSummary[],
  fromIso: string | undefined,
  toIso: string | undefined,
): ApplicationSummary[] {
  if (!fromIso && !toIso) return apps;
  return apps.filter((app) => {
    const day = (app.applied_on ?? app.created_at).slice(0, 10);
    if (fromIso && day < fromIso) return false;
    if (toIso && day > toIso) return false;
    return true;
  });
}
