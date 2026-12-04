import type { ApplicationStatus, CsvFieldKey, DateFormatPref } from "@jobtrail/contracts";

const HEADER_SYNONYMS: Array<{ field: CsvFieldKey; synonyms: string[] }> = [
  { field: "company", synonyms: ["company", "employer", "organization", "org", "company name"] },
  { field: "title", synonyms: ["title", "role", "position", "job", "job title", "role title"] },
  { field: "status", synonyms: ["status", "stage", "state", "result"] },
  { field: "source", synonyms: ["source", "platform", "board", "found on", "via"] },
  { field: "job_url", synonyms: ["link", "url", "job link", "posting", "job_url", "job url"] },
  { field: "applied_on", synonyms: ["applied", "date", "applied date", "date applied", "applied_on"] },
  { field: "location", synonyms: ["location", "city", "where"] },
  { field: "notes", synonyms: ["notes", "comments", "remarks", "note"] },
  { field: "salary", synonyms: ["salary", "pay", "compensation", "ctc"] },
];

const DEFAULT_STATUS_MAP: Record<string, ApplicationStatus> = {
  applied: "applied",
  submitted: "applied",
  sent: "applied",
  oa: "assessment",
  "online test": "assessment",
  assessment: "assessment",
  test: "assessment",
  phone: "screening",
  hr: "screening",
  recruiter: "screening",
  screen: "screening",
  screening: "screening",
  interview: "interviewing",
  interviewing: "interviewing",
  technical: "interviewing",
  onsite: "interviewing",
  final: "interviewing",
  offer: "offer",
  accepted: "accepted",
  joined: "accepted",
  rejected: "rejected",
  declined: "rejected",
  no: "rejected",
  denied: "rejected",
  withdrawn: "withdrawn",
  cancelled: "withdrawn",
  canceled: "withdrawn",
  "no response": "ghosted",
  ghosted: "ghosted",
  none: "ghosted",
  silent: "ghosted",
  saved: "wishlist",
  "to apply": "wishlist",
  wishlist: "wishlist",
};

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function detectDelimiter(text: string): "," | ";" | "\t" {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts: Array<{ delim: "," | ";" | "\t"; count: number }> = [
    { delim: ",", count: (firstLine.match(/,/g) ?? []).length },
    { delim: ";", count: (firstLine.match(/;/g) ?? []).length },
    { delim: "\t", count: (firstLine.match(/\t/g) ?? []).length },
  ];
  counts.sort((a, b) => b.count - a.count);
  return counts[0]!.count > 0 ? counts[0]!.delim : ",";
}

export function parseCsvText(rawText: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = rawText.replace(/^\uFEFF/, "");
  if (!text.trim()) return { headers: [], rows: [] };

  const delimiter = detectDelimiter(text);
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmpty = matrix.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0]!.map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < nonEmpty.length; i += 1) {
    const line = nonEmpty[i]!;
    const obj: Record<string, string> = {};
    for (let col = 0; col < headers.length; col += 1) {
      const h = headers[col];
      if (!h) continue;
      obj[h] = (line[col] ?? "").trim();
    }
    rows.push(obj);
  }

  return { headers, rows };
}

export function suggestColumnMapping(headers: string[]): Record<string, CsvFieldKey | null> {
  const mapping: Record<string, CsvFieldKey | null> = {};
  const used = new Set<CsvFieldKey>();

  for (const header of headers) {
    const norm = header.trim().toLowerCase().replace(/[_-]+/g, " ");
    let matched: CsvFieldKey | null = null;
    for (const entry of HEADER_SYNONYMS) {
      if (used.has(entry.field)) continue;
      if (entry.synonyms.includes(norm)) {
        matched = entry.field;
        used.add(entry.field);
        break;
      }
    }
    mapping[header] = matched;
  }

  return mapping;
}

export function mapStatusValue(
  raw: string,
  customMap: Record<string, ApplicationStatus> = {},
): ApplicationStatus | null {
  const norm = raw.trim().toLowerCase();
  if (!norm) return "applied";
  if (customMap[raw] !== undefined) return customMap[raw];
  if (customMap[norm] !== undefined) return customMap[norm];
  return DEFAULT_STATUS_MAP[norm] ?? null;
}

function validYmd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseImportDate(
  raw: string,
  pref: DateFormatPref = "auto",
): { date: string | null; ambiguous: boolean; error?: string } {
  const v = raw.trim();
  if (!v) return { date: null, ambiguous: false };

  // ISO YYYY-MM-DD
  const isoMatch = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const iso = validYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid date "${v}"` };
  }

  // D MMM YYYY (e.g. 4 Dec 2026)
  const textMatch = v.match(/^(\d{1,2})\s+([A-Za-z]{3,4})\s+(\d{4})$/);
  if (textMatch) {
    const mon = MONTHS[textMatch[2]!.toLowerCase()];
    if (mon) {
      const iso = validYmd(Number(textMatch[3]), mon, Number(textMatch[1]));
      return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid date "${v}"` };
    }
  }

  // Slash dates: A/B/YYYY
  const slashMatch = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);

    if (pref === "DD/MM/YYYY") {
      const iso = validYmd(y, b, a);
      return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid DD/MM/YYYY date "${v}"` };
    }
    if (pref === "MM/DD/YYYY") {
      const iso = validYmd(y, a, b);
      return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid MM/DD/YYYY date "${v}"` };
    }

    // auto mode: if both <= 12 and a !== b, refuse to guess silently!
    if (a <= 12 && b <= 12 && a !== b) {
      return {
        date: null,
        ambiguous: true,
        error: `Ambiguous date "${v}" — choose DD/MM/YYYY or MM/DD/YYYY`,
      };
    }
    if (a > 12) {
      const iso = validYmd(y, b, a);
      return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid date "${v}"` };
    }
    if (b > 12) {
      const iso = validYmd(y, a, b);
      return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid date "${v}"` };
    }
    // a === b <= 12 (e.g. 04/04/2026)
    const iso = validYmd(y, b, a);
    return iso ? { date: iso, ambiguous: false } : { date: null, ambiguous: false, error: `Invalid date "${v}"` };
  }

  return { date: null, ambiguous: false, error: `Unrecognized date format "${v}"` };
}

export function parseSalaryRange(raw: string): { min: number | null; max: number | null } {
  const cleaned = raw.trim().toLowerCase().replace(/[,$৳€£]/g, "");
  if (!cleaned) return { min: null, max: null };

  const rangeMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*(k)?\s*[-–to]+\s*(\d+(?:\.\d+)?)\s*(k)?/);
  if (rangeMatch) {
    const hasK = Boolean(rangeMatch[2] || rangeMatch[4]);
    const mult = hasK ? 1000 : 1;
    const minVal = Math.round(Number(rangeMatch[1]) * (rangeMatch[2] || hasK ? mult : 1));
    const maxVal = Math.round(Number(rangeMatch[3]) * (rangeMatch[4] || hasK ? mult : 1));
    if (!Number.isNaN(minVal) && !Number.isNaN(maxVal) && minVal <= maxVal) {
      return { min: minVal, max: maxVal };
    }
  }

  const singleMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(k)?/);
  if (singleMatch) {
    const val = Math.round(Number(singleMatch[1]) * (singleMatch[2] ? 1000 : 1));
    if (!Number.isNaN(val)) return { min: val, max: val };
  }

  return { min: null, max: null };
}

export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
