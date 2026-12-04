import { dateColumnToIso } from "../../clock/timezone.js";

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function formatIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export interface IcsEventInput {
  uid: string;
  sequence: number;
  summary: string;
  start: Date;
  end?: Date;
  allDayDate?: string;
  location?: string;
  dtstamp: Date;
}

export function buildIcsFeed(events: IcsEventInput[]): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JobTrail//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:JobTrail",
  ];

  for (const ev of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${ev.uid}@jobtrail`);
    lines.push(`SEQUENCE:${ev.sequence}`);
    lines.push(`DTSTAMP:${formatIcsUtc(ev.dtstamp)}`);
    if (ev.allDayDate) {
      const ymd = dateColumnToIso(ev.allDayDate) ?? ev.allDayDate;
      lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(ymd)}`);
    } else {
      lines.push(`DTSTART:${formatIcsUtc(ev.start)}`);
      const end = ev.end ?? new Date(ev.start.getTime() + 15 * 60 * 1000);
      lines.push(`DTEND:${formatIcsUtc(end)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.summary)}`);
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
