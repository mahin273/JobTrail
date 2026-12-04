export interface ExtractedJob {
  company: string;
  title: string;
  location: string;
  job_url: string;
  job_description: string;
  source: string;
  employment_type?: "full_time" | "part_time" | "contract" | "internship" | "other";
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
  deadline_on?: string;
}

interface SiteAdapter {
  match: (hostname: string) => boolean;
  source: string;
  extract: (doc: Document) => Partial<ExtractedJob>;
}

function textOf(doc: Document, selectors: string[]): string {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const t = el?.textContent?.trim();
    if (t) return t;
  }
  return "";
}

function htmlToPlainText(html: string): string {
  if (!html) return "";
  const div = document.createElement("div");
  div.innerHTML = html
    .replace(/<\/(p|div|li|h[1-6]|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n");
  return (div.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

const SITE_ADAPTERS: SiteAdapter[] = [
  {
    match: (h) => h.includes("linkedin.com"),
    source: "linkedin",
    extract: (doc) => ({
      title: textOf(doc, [
        ".job-details-jobs-unified-top-card__job-title",
        "h1.top-card-layout__title",
        "h1",
      ]),
      company: textOf(doc, [
        ".job-details-jobs-unified-top-card__company-name",
        ".topcard__org-name-link",
      ]),
      location: textOf(doc, [
        ".job-details-jobs-unified-top-card__bullet",
        ".topcard__flavor--bullet",
      ]),
      job_description: textOf(doc, [".jobs-description__content", ".description__text"]),
    }),
  },
  {
    match: (h) => h.includes("greenhouse.io"),
    source: "company_site",
    extract: (doc) => ({
      title: textOf(doc, [".app-title", "h1"]),
      company: textOf(doc, [".company-name"]).replace(/^at\s+/i, ""),
      location: textOf(doc, [".location"]),
      job_description: textOf(doc, ["#content"]),
    }),
  },
  {
    match: (h) => h.includes("lever.co"),
    source: "company_site",
    extract: (doc) => ({
      title: textOf(doc, [".posting-headline h2", "h2"]),
      location: textOf(doc, [".posting-categories .location"]),
      job_description: textOf(doc, [".section-wrapper"]),
    }),
  },
  {
    match: (h) => h.includes("indeed.com"),
    source: "indeed",
    extract: (doc) => ({
      title: textOf(doc, ["h1.jobsearch-JobInfoHeader-title", "h1"]),
      company: textOf(doc, ['[data-testid="inlineHeader-companyName"]', ".jobsearch-InlineCompanyRating"]),
      location: textOf(doc, ['[data-testid="inlineHeader-companyLocation"]']),
      job_description: textOf(doc, ["#jobDescriptionText"]),
    }),
  },
  {
    match: (h) => h.includes("bdjobs.com"),
    source: "bdjobs",
    extract: (doc) => ({
      title: textOf(doc, [".job-title", "h2", "h1"]),
      company: textOf(doc, [".company-name", "h3"]),
      location: textOf(doc, [".job-location"]),
    }),
  },
  {
    match: (h) => h.includes("glassdoor."),
    source: "glassdoor",
    extract: (doc) => ({
      title: textOf(doc, ['[data-test="job-title"]', "h1"]),
      company: textOf(doc, ['[data-test="employer-name"]']),
      location: textOf(doc, ['[data-test="location"]']),
    }),
  },
  {
    match: (h) => h.includes("workable.com"),
    source: "company_site",
    extract: (doc) => ({
      title: textOf(doc, ['[data-ui="job-title"]', "h1"]),
      location: textOf(doc, ['[data-ui="job-location"]']),
      job_description: textOf(doc, ['[data-ui="job-description"]']),
    }),
  },
];

function extractJsonLdJobPosting(doc: Document): Partial<ExtractedJob> {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const sc of scripts) {
    try {
      const parsed = JSON.parse(sc.textContent ?? "");
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const typeVal = (item as Record<string, unknown>)["@type"];
        const isJob =
          typeVal === "JobPosting" ||
          (Array.isArray(typeVal) && typeVal.includes("JobPosting"));
        if (!isJob) continue;

        const jp = item as Record<string, unknown>;
        const org = jp.hiringOrganization as Record<string, unknown> | undefined;
        const loc = jp.jobLocation as Record<string, unknown> | Array<Record<string, unknown>> | undefined;
        const firstLoc = Array.isArray(loc) ? loc[0] : loc;
        const addr = firstLoc?.address as Record<string, unknown> | undefined;
        const locationParts = [
          addr?.addressLocality,
          addr?.addressRegion,
          addr?.addressCountry,
        ].filter((x): x is string => typeof x === "string" && x.length > 0);

        const salary = jp.baseSalary as Record<string, unknown> | undefined;
        const salaryVal = salary?.value as Record<string, unknown> | undefined;
        const minSal =
          typeof salaryVal?.minValue === "number"
            ? salaryVal.minValue
            : typeof salaryVal?.value === "number"
              ? salaryVal.value
              : undefined;
        const maxSal =
          typeof salaryVal?.maxValue === "number" ? salaryVal.maxValue : minSal;

        const empTypeRaw = String(jp.employmentType ?? "").toLowerCase();
        const empType: ExtractedJob["employment_type"] = empTypeRaw.includes("intern")
          ? "internship"
          : empTypeRaw.includes("part")
            ? "part_time"
            : empTypeRaw.includes("contract")
              ? "contract"
              : empTypeRaw.includes("full")
                ? "full_time"
                : undefined;

        const validThrough =
          typeof jp.validThrough === "string" ? jp.validThrough.slice(0, 10) : undefined;

        return {
          title: typeof jp.title === "string" ? jp.title.trim() : "",
          company: typeof org?.name === "string" ? org.name.trim() : "",
          location: locationParts.join(", "),
          job_description:
            typeof jp.description === "string" ? htmlToPlainText(jp.description) : "",
          employment_type: empType,
          salary_min: minSal,
          salary_max: maxSal,
          salary_currency:
            typeof salary?.currency === "string" ? salary.currency.slice(0, 3).toUpperCase() : undefined,
          deadline_on:
            validThrough && /^\d{4}-\d{2}-\d{2}$/.test(validThrough) ? validThrough : undefined,
        };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return {};
}

function extractOpenGraph(doc: Document): Partial<ExtractedJob> {
  const ogTitle =
    doc.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ?? "";
  const ogSite =
    doc.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim() ?? "";
  return {
    title: ogTitle || doc.title.trim(),
    company: ogSite,
  };
}

export function extractJobFromDocument(
  doc: Document,
  pageUrl: string,
  selectionText = "",
): ExtractedJob {
  let hostname = "";
  try {
    hostname = new URL(pageUrl).hostname.toLowerCase();
  } catch {
    hostname = "";
  }

  const ld = extractJsonLdJobPosting(doc);
  const og = extractOpenGraph(doc);
  const adapter = SITE_ADAPTERS.find((a) => a.match(hostname));
  const siteData = adapter ? adapter.extract(doc) : {};

  return {
    company: ld.company || siteData.company || og.company || "",
    title: ld.title || siteData.title || og.title || "",
    location: ld.location || siteData.location || "",
    job_url: pageUrl,
    job_description:
      selectionText.trim() || ld.job_description || siteData.job_description || "",
    source: adapter?.source ?? "other",
    employment_type: ld.employment_type,
    salary_min: ld.salary_min,
    salary_max: ld.salary_max,
    salary_currency: ld.salary_currency,
    deadline_on: ld.deadline_on,
  };
}
