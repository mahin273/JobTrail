import type { ApplicationStatus } from "@jobtrail/contracts";

export interface EmailAnalysis {
  suggestedStatus: ApplicationStatus | null;
  evidence: string | null;
  meetingUrl: string | null;
  suggestedDateTimeLocal: string | null;
}

const RULES: Array<{
  status: ApplicationStatus | null;
  phrases: string[];
  requiresAny?: string[];
}> = [
  {
    status: "offer",
    phrases: ["pleased to offer", "offer letter", "we'd like to offer", "formal offer"],
  },
  {
    status: "rejected",
    phrases: [
      "we regret",
      "unfortunately",
      "not moving forward",
      "other candidates",
      "will not be proceeding",
      "decided not to proceed",
    ],
  },
  {
    status: "assessment",
    phrases: [
      "assessment",
      "coding test",
      "hackerrank",
      "codility",
      "codesignal",
      "take-home",
      "online test",
    ],
  },
  {
    status: "screening",
    phrases: ["schedule", "availability", "invite you to interview", "interview with"],
    requiresAny: ["recruiter", "hr", "introductory call", "phone screen", "talent"],
  },
  {
    status: "interviewing",
    phrases: [
      "schedule",
      "availability",
      "invite you to interview",
      "interview with",
      "technical round",
    ],
  },
  {
    status: null,
    phrases: ["received your application", "thank you for applying", "application received"],
  },
];

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function toDateTimeLocal(year: number, month: number, day: number, hour: number, minute: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

function parseTimePart(text: string): { hour: number; minute: number } {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m) return { hour: 10, minute: 0 };
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? "0");
  const meridiem = m[3]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return { hour: 10, minute: 0 };
  return { hour, minute };
}

function extractDateTimeLocal(text: string, referenceDate = new Date()): string | null {
  // 1. ISO date/time: 2026-12-22 14:30 or 2026-12-22 at 3 pm
  const isoMatch = text.match(
    /\b(20\d{2})-(\d{2})-(\d{2})(?:[\s,T]+(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?/i,
  );
  if (isoMatch) {
    const t = isoMatch[4] ? parseTimePart(isoMatch[4]) : { hour: 10, minute: 0 };
    return toDateTimeLocal(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
      t.hour,
      t.minute,
    );
  }

  // 2. "10 Dec 2026 at 3 pm" or "10 Dec at 3:30 pm"
  const dayFirst = text.match(
    /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(20\d{2}))?(?:\s+(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?/i,
  );
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = MONTHS[(dayFirst[2] ?? "").toLowerCase()];
    const year = dayFirst[3] ? Number(dayFirst[3]) : referenceDate.getFullYear();
    const t = dayFirst[4] ? parseTimePart(dayFirst[4]) : { hour: 10, minute: 0 };
    if (month && day >= 1 && day <= 31) {
      return toDateTimeLocal(year, month, day, t.hour, t.minute);
    }
  }

  // 3. "Dec 10, 2026 at 3 pm" or "December 10 at 14:00"
  const monthFirst = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:\s*,?\s*(20\d{2}))?(?:\s+(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?/i,
  );
  if (monthFirst) {
    const month = MONTHS[(monthFirst[1] ?? "").toLowerCase()];
    const day = Number(monthFirst[2]);
    const year = monthFirst[3] ? Number(monthFirst[3]) : referenceDate.getFullYear();
    const t = monthFirst[4] ? parseTimePart(monthFirst[4]) : { hour: 10, minute: 0 };
    if (month && day >= 1 && day <= 31) {
      return toDateTimeLocal(year, month, day, t.hour, t.minute);
    }
  }

  return null;
}

function extractMeetingUrl(text: string): string | null {
  const match = text.match(
    /https:\/\/(?:[\w.-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com)\/[^\s<>"')]+/i,
  );
  return match ? match[0] : null;
}

/** Deterministic heuristic analyzer for pasted recruiter emails (§15.3). */
export function analyzeRecruiterEmail(rawText: string, referenceDate = new Date()): EmailAnalysis {
  const text = rawText.trim();
  if (!text) {
    return {
      suggestedStatus: null,
      evidence: null,
      meetingUrl: null,
      suggestedDateTimeLocal: null,
    };
  }
  const lower = text.toLowerCase();

  let suggestedStatus: ApplicationStatus | null = null;
  let evidence: string | null = null;

  for (const rule of RULES) {
    const matchedPhrase = rule.phrases.find((p) => lower.includes(p));
    if (!matchedPhrase) continue;
    if (rule.requiresAny && !rule.requiresAny.some((req) => lower.includes(req))) {
      continue;
    }
    suggestedStatus = rule.status;
    evidence = matchedPhrase;
    break;
  }

  return {
    suggestedStatus,
    evidence,
    meetingUrl: extractMeetingUrl(text),
    suggestedDateTimeLocal: extractDateTimeLocal(text, referenceDate),
  };
}
