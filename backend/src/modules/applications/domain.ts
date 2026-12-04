import type { ApplicationStatus } from "@jobtrail/contracts";
import { CLOSED_STATUSES } from "@jobtrail/contracts";
import { addDaysToIsoDate, formatLocalDate, localDateTimeToUtc } from "../../clock/timezone.js";

const CLOSED_SET = new Set<string>(CLOSED_STATUSES);

export function isClosedStatus(status: string): boolean {
  return CLOSED_SET.has(status);
}

export interface StatusSideEffectPlan {
  setAppliedOn: string | null;
  setClosedAt: "now" | "null" | "unchanged";
  upsertFollowupDueAt: Date | null;
  deleteOpenFollowup: boolean;
  cancelAllOpenAutoReminders: boolean;
}

export function planStatusChange(input: {
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  currentAppliedOn: string | null;
  now: Date;
  timezone: string;
  followupAfterDays: number;
}): StatusSideEffectPlan {
  const wasClosed = input.fromStatus !== null && isClosedStatus(input.fromStatus);
  const willBeClosed = isClosedStatus(input.toStatus);

  let setClosedAt: "now" | "null" | "unchanged" = "unchanged";
  if (willBeClosed) {
    setClosedAt = "now";
  } else if (wasClosed && !willBeClosed) {
    setClosedAt = "null";
  }

  const effectiveAppliedOn =
    input.toStatus === "applied"
      ? input.currentAppliedOn ?? formatLocalDate(input.now, input.timezone)
      : null;

  const setAppliedOn =
    input.toStatus === "applied" && input.currentAppliedOn === null
      ? effectiveAppliedOn
      : null;

  let upsertFollowupDueAt: Date | null = null;
  if (input.toStatus === "applied" && effectiveAppliedOn) {
    const dueDate = addDaysToIsoDate(effectiveAppliedOn, input.followupAfterDays);
    upsertFollowupDueAt = localDateTimeToUtc(dueDate, 9, 0, input.timezone);
  }

  const deleteOpenFollowup =
    input.fromStatus === "applied" && input.toStatus !== "applied" && !willBeClosed;

  return {
    setAppliedOn,
    setClosedAt,
    upsertFollowupDueAt,
    deleteOpenFollowup,
    cancelAllOpenAutoReminders: willBeClosed,
  };
}

export function computeDeadlineReminderDueAt(
  deadlineOn: string,
  timezone: string,
): Date {
  const dueDate = addDaysToIsoDate(deadlineOn, -2);
  return localDateTimeToUtc(dueDate, 9, 0, timezone);
}
