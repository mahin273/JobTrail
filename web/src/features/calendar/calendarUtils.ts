import type { ApplicationSummary, Interview, Reminder } from "@jobtrail/contracts";
import { formatDateTime, formatShortDate, todayIsoLocal } from "../../lib/dates.js";

export type CalendarViewMode = "month" | "week" | "agenda";
export type CalendarCategoryFilter = "all" | "interview" | "deadline" | "reminder";

export type CalendarItem =
  | {
      key: string;
      id: string;
      kind: "interview";
      dayKey: string;
      ts: number;
      title: string;
      subtitle: string;
      timeLabel: string;
      appId: string;
      link?: string;
      status: string;
    }
  | {
      key: string;
      id: string;
      kind: "deadline";
      dayKey: string;
      ts: number;
      title: string;
      subtitle: string;
      timeLabel: string;
      appId: string;
    }
  | {
      key: string;
      id: string;
      kind: "reminder";
      dayKey: string;
      ts: number;
      title: string;
      subtitle: string;
      timeLabel: string;
      appId: string | null;
      reminderKind: Reminder["kind"];
      isOverdue: boolean;
    };

/** Format a Date to local YYYY-MM-DD (or in a specific IANA timezone when provided). */
export function toDayKey(date: Date, timeZone?: string): string {
  if (Number.isNaN(date.getTime())) return todayIsoLocal();
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(date);
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      const d = parts.find((p) => p.type === "day")?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fallback to browser local date if timezone string is unsupported.
    }
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDayKey(dayKey: string): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dayKey: string, delta: number): string {
  const dt = parseDayKey(dayKey);
  dt.setDate(dt.getDate() + delta);
  return toDayKey(dt);
}

export function addMonths(anchorDayKey: string, delta: number): string {
  const dt = parseDayKey(anchorDayKey);
  const day = dt.getDate();
  dt.setDate(1);
  dt.setMonth(dt.getMonth() + delta);
  const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  dt.setDate(Math.min(day, lastDay));
  return toDayKey(dt);
}

/** Returns 35 or 42 day keys (Sun -> Sat) covering the month of anchorDayKey. */
export function getMonthGridDays(anchorDayKey: string): string[] {
  const anchor = parseDayKey(anchorDayKey);
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12);

  const startOffset = firstOfMonth.getDay(); // 0 = Sun
  const totalDays = startOffset + lastOfMonth.getDate();
  const cellCount = totalDays <= 35 ? 35 : 42;

  const firstCell = new Date(firstOfMonth);
  firstCell.setDate(firstOfMonth.getDate() - startOffset);

  const days: string[] = [];
  for (let i = 0; i < cellCount; i++) {
    const cur = new Date(firstCell);
    cur.setDate(firstCell.getDate() + i);
    days.push(toDayKey(cur));
  }
  return days;
}

/** Returns 7 day keys (Sun -> Sat) for the week containing anchorDayKey. */
export function getWeekDays(anchorDayKey: string): string[] {
  const anchor = parseDayKey(anchorDayKey);
  const start = new Date(anchor);
  start.setDate(anchor.getDate() - anchor.getDay());
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    days.push(toDayKey(cur));
  }
  return days;
}

export function formatMonthHeading(dayKey: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(parseDayKey(dayKey));
}

export function formatWeekHeading(dayKey: string): string {
  const days = getWeekDays(dayKey);
  const first = parseDayKey(days[0] ?? dayKey);
  const last = parseDayKey(days[6] ?? dayKey);
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const year = last.getFullYear();
  return `${fmt.format(first)} – ${fmt.format(last)}, ${year}`;
}

export function formatFullDayHeading(dayKey: string, todayKey: string): string {
  if (dayKey === todayKey) return `Today · ${formatShortDate(dayKey)}`;
  if (dayKey === addDays(todayKey, 1)) return `Tomorrow · ${formatShortDate(dayKey)}`;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parseDayKey(dayKey));
}

export function buildCalendarItems(params: {
  interviews: Interview[];
  applications: ApplicationSummary[];
  reminders: Reminder[];
  userTimeZone?: string;
  nowMs?: number;
}): CalendarItem[] {
  const now = params.nowMs ?? Date.now();
  const items: CalendarItem[] = [];

  for (const iv of params.interviews) {
    const tz = iv.timezone || params.userTimeZone;
    const dt = new Date(iv.scheduled_at);
    const timeStr = (() => {
      try {
        return new Intl.DateTimeFormat("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          ...(tz ? { timeZone: tz } : {}),
        }).format(dt);
      } catch {
        return formatDateTime(iv.scheduled_at);
      }
    })();

    items.push({
      key: `iv-${iv.id}`,
      id: iv.id,
      kind: "interview",
      dayKey: toDayKey(dt, tz),
      ts: dt.getTime(),
      title: `${iv.company_name ?? "Interview"}${iv.application_title ? ` — ${iv.application_title}` : ""}`,
      subtitle: `Round ${iv.round_no} · ${iv.kind.replace(/_/g, " ")} (${iv.duration_min} min${iv.mode ? `, ${iv.mode}` : ""})`,
      timeLabel: timeStr,
      appId: iv.application_id,
      link: iv.location_or_link,
      status: iv.status,
    });
  }

  for (const app of params.applications) {
    if (!app.deadline_on) continue;
    const dayKey = app.deadline_on.slice(0, 10);
    items.push({
      key: `dl-${app.id}`,
      id: app.id,
      kind: "deadline",
      dayKey,
      ts: parseDayKey(dayKey).getTime(),
      title: `${app.company_name_snapshot} — ${app.title}`,
      subtitle: "Application deadline",
      timeLabel: "All day",
      appId: app.id,
    });
  }

  for (const rem of params.reminders) {
    const dt = new Date(rem.due_at);
    const timeStr = (() => {
      try {
        return new Intl.DateTimeFormat("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          ...(params.userTimeZone ? { timeZone: params.userTimeZone } : {}),
        }).format(dt);
      } catch {
        return formatDateTime(rem.due_at);
      }
    })();
    const subtitleParts = [rem.kind.replace(/_/g, " ")];
    if (rem.company_name) {
      subtitleParts.push(
        rem.application_title ? `${rem.company_name} — ${rem.application_title}` : rem.company_name,
      );
    }

    items.push({
      key: `rem-${rem.id}`,
      id: rem.id,
      kind: "reminder",
      dayKey: toDayKey(dt, params.userTimeZone),
      ts: dt.getTime(),
      title: rem.title,
      subtitle: subtitleParts.join(" · "),
      timeLabel: timeStr,
      appId: rem.application_id,
      reminderKind: rem.kind,
      isOverdue: !rem.done_at && dt.getTime() < now,
    });
  }

  return items.sort((a, b) => a.ts - b.ts);
}
