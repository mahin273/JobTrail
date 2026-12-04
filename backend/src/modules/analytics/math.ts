export const RESPONSE_STATUSES = new Set([
  "screening",
  "assessment",
  "interviewing",
  "offer",
  "accepted",
  "rejected",
]);

export const FUNNEL_STAGES = [
  "applied",
  "screening",
  "assessment",
  "interviewing",
  "offer",
  "accepted",
] as const;

export function safeRate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Number((numerator / denominator).toFixed(3));
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return Number(sorted[mid]!.toFixed(1));
  }
  return Number(((sorted[mid - 1]! + sorted[mid]!) / 2).toFixed(1));
}

export function isoWeekBucket(date: Date): string {
  // Monday-start UTC week YYYY-MM-DD
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}
