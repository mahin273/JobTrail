import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CsvPreviewResponse, JsonExport } from "@jobtrail/contracts";
import { parseImportDate, parseSalaryRange, suggestColumnMapping } from "../src/modules/importexport/csv.js";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Import & Export", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let token: string;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    const session = await createAndLoginUser(h.app, "import-owner@example.com");
    token = session.accessToken;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("maps header synonyms, parses salary ranges, and enforces ambiguous date rule", () => {
    const mapping = suggestColumnMapping([
      "Employer",
      "Role",
      "Stage",
      "Platform",
      "Job Link",
      "Date Applied",
      "City",
      "Remarks",
      "Compensation",
    ]);
    expect(mapping).toEqual({
      Employer: "company",
      Role: "title",
      Stage: "status",
      Platform: "source",
      "Job Link": "job_url",
      "Date Applied": "applied_on",
      City: "location",
      Remarks: "notes",
      Compensation: "salary",
    });

    expect(parseSalaryRange("40-55k")).toEqual({ min: 40000, max: 55000 });
    expect(parseImportDate("04/12/2026", "auto").ambiguous).toBe(true);
    expect(parseImportDate("04/12/2026", "DD/MM/YYYY").date).toBe("2026-12-04");
    expect(parseImportDate("04/12/2026", "MM/DD/YYYY").date).toBe("2026-04-12");
    expect(parseImportDate("4 Dec 2026", "auto").date).toBe("2026-12-04");
  });

  it("previews CSV, blocks unmapped status, commits atomically, and undoes batch", async () => {
    // Pre-existing company that should survive undo
    await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "ExistingCo", title: "Existing Role" }),
    });

    const csv = `\uFEFFEmployer;Role;Stage;Date Applied;Job Link;Remarks
ExistingCo;Second Role;Submitted;01/12/2026;https://example.com/1;Great team
NewBatchCo;Backend Dev;StrangeCustomStage;02/12/2026;https://example.com/2;Note here`;

    const prevRes = await h.app.request("/api/v1/import/csv/preview", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ csv_text: csv, date_format: "DD/MM/YYYY" }),
    });
    expect(prevRes.status).toBe(200);
    const preview = (await prevRes.json()) as CsvPreviewResponse;
    expect(preview.unmapped_statuses).toEqual(["StrangeCustomStage"]);

    // Commit without mapping StrangeCustomStage fails with 422
    const blockedRes = await h.app.request("/api/v1/import/csv/commit", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        csv_text: csv,
        filename: "jobs.csv",
        mapping: preview.suggested_mapping,
        status_map: {},
        date_format: "DD/MM/YYYY",
        skip_duplicates: true,
      }),
    });
    expect(blockedRes.status).toBe(422);

    // Commit with mapped status succeeds
    const commitRes = await h.app.request("/api/v1/import/csv/commit", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        csv_text: csv,
        filename: "jobs.csv",
        mapping: preview.suggested_mapping,
        status_map: { StrangeCustomStage: "interviewing" },
        date_format: "DD/MM/YYYY",
        skip_duplicates: true,
      }),
    });
    expect(commitRes.status).toBe(201);
    const committed = (await commitRes.json()) as {
      batch_id: string;
      created: number;
      skipped: number;
    };
    expect(committed.created).toBe(2);

    // Re-committing same CSV skips duplicates
    const dupRes = await h.app.request("/api/v1/import/csv/commit", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        csv_text: csv,
        filename: "jobs.csv",
        mapping: preview.suggested_mapping,
        status_map: { StrangeCustomStage: "interviewing" },
        date_format: "DD/MM/YYYY",
        skip_duplicates: true,
      }),
    });
    const dupCommitted = (await dupRes.json()) as { created: number; skipped: number };
    expect(dupCommitted.created).toBe(0);
    expect(dupCommitted.skipped).toBe(2);

    // Undo by user B returns 404
    const userB = await createAndLoginUser(h.app, "other-import@example.com");
    const undoForbidden = await h.app.request(`/api/v1/import/batches/${committed.batch_id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${userB.accessToken}` },
    });
    expect(undoForbidden.status).toBe(404);

    // Undo by owner removes only the 2 imported apps and orphan NewBatchCo, keeps ExistingCo
    const undoOk = await h.app.request(`/api/v1/import/batches/${committed.batch_id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(undoOk.status).toBe(200);
    const undone = (await undoOk.json()) as { deleted_applications: number };
    expect(undone.deleted_applications).toBe(2);

    const remainingApps = (await (
      await h.app.request("/api/v1/applications", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { items: Array<{ company_name_snapshot: string }> };
    expect(remainingApps.items.map((a) => a.company_name_snapshot)).toEqual(["ExistingCo"]);

    const remainingCompanies = (await (
      await h.app.request("/api/v1/companies", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { items: Array<{ name: string }> };
    expect(remainingCompanies.items.map((c) => c.name)).toEqual(["ExistingCo"]);
  });

  it("exports JSON and CSV cleanly and round-trips JSON export through import", async () => {
    await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "RoundTrip Inc",
        title: "Full Stack Engineer",
        status: "interviewing",
        tags: ["ts", "react"],
      }),
    });

    const jsonRes = await h.app.request("/api/v1/export.json", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(jsonRes.status).toBe(200);
    const dump = (await jsonRes.json()) as JsonExport;
    expect(dump.schema_version).toBe(1);
    expect(dump.applications.length).toBe(1);
    expect(dump.status_events.length).toBe(1);
    expect(JSON.stringify(dump)).not.toContain("password_hash");

    const csvRes = await h.app.request("/api/v1/export.csv", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("RoundTrip Inc");
    expect(csvText).toContain("Full Stack Engineer");

    // Import JSON dump into a second clean account and verify round-trip equality
    const user2 = await createAndLoginUser(h.app, "roundtrip2@example.com");
    const importRes = await h.app.request("/api/v1/import/json", {
      method: "POST",
      headers: { authorization: `Bearer ${user2.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(dump),
    });
    expect(importRes.status).toBe(201);

    const dump2 = (await (
      await h.app.request("/api/v1/export.json", {
        headers: { authorization: `Bearer ${user2.accessToken}` },
      })
    ).json()) as JsonExport;
    expect(dump2.applications.length).toBe(1);
    expect(dump2.applications[0]?.title).toBe("Full Stack Engineer");
    expect(dump2.status_events.length).toBe(1);
    expect(dump2.tags.length).toBe(2);
  });
});
