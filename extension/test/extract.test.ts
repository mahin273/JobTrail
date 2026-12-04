import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractJobFromDocument } from "../src/adapters/extract.js";

function loadFixture(name: string): Document {
  const html = fs.readFileSync(path.resolve(__dirname, "fixtures", name), "utf8");
  const parser = new DOMParser();
  return parser.parseFromString(html, "text/html");
}

describe("Extension job extraction pipeline", () => {
  it("extracts schema.org JobPosting JSON-LD fields and strips HTML from description", () => {
    const doc = loadFixture("jsonld-job.html");
    const job = extractJobFromDocument(doc, "https://careers.acme.example.com/jobs/1");
    expect(job.company).toBe("Acme Systems");
    expect(job.title).toBe("Junior Backend Engineer");
    expect(job.location).toBe("Dhaka, BD");
    expect(job.employment_type).toBe("full_time");
    expect(job.salary_min).toBe(40000);
    expect(job.salary_max).toBe(55000);
    expect(job.salary_currency).toBe("BDT");
    expect(job.deadline_on).toBe("2026-12-31");
    expect(job.job_description).toContain("Build APIs with TypeScript and Postgres.");
    expect(job.job_description).not.toContain("<p>");
  });

  it("extracts LinkedIn site adapter fields when JSON-LD is absent", () => {
    const doc = loadFixture("linkedin-job.html");
    const job = extractJobFromDocument(doc, "https://www.linkedin.com/jobs/view/123456");
    expect(job.source).toBe("linkedin");
    expect(job.company).toBe("Gamma Cloud");
    expect(job.title).toBe("Platform Engineer");
    expect(job.location).toBe("Remote");
    expect(job.job_description).toContain("Manage Kubernetes");
  });

  it("falls back to OpenGraph and user selection", () => {
    const doc = loadFixture("opengraph-job.html");
    const job = extractJobFromDocument(
      doc,
      "https://jobs.delta.example/fe",
      "Selected JD text from page",
    );
    expect(job.company).toBe("Delta Labs");
    expect(job.title).toBe("Frontend Developer");
    expect(job.job_description).toBe("Selected JD text from page");
  });
});
