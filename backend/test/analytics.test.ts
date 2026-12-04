import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AnalyticsSummary, DocumentLink } from "@jobtrail/contracts";
import { computeMedian, isoWeekBucket, safeRate } from "../src/modules/analytics/math.js";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Analytics math and fixture endpoints", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    tokenA = (await createAndLoginUser(h.app, "ana-a@example.com")).accessToken;
    tokenB = (await createAndLoginUser(h.app, "ana-b@example.com")).accessToken;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("computes median, safeRate, and ISO week buckets accurately", () => {
    expect(safeRate(0, 0)).toBeNull();
    expect(safeRate(1, 4)).toBe(0.25);
    expect(computeMedian([])).toBeNull();
    expect(computeMedian([10, 2, 6])).toBe(6);
    expect(computeMedian([10, 2, 6, 4])).toBe(5);
    expect(isoWeekBucket(new Date("2026-12-04T09:00:00Z"))).toBe("2026-11-30");
  });

  it("returns null rates when applied is 0 and excludes wishlist items", async () => {
    await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "WishCo", title: "Dev", status: "wishlist" }),
    });

    const sumRes = await h.app.request("/api/v1/analytics/summary", {
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(sumRes.status).toBe(200);
    const sum = (await sumRes.json()) as AnalyticsSummary;
    expect(sum.applied).toBe(0);
    expect(sum.active).toBe(1);
    expect(sum.response_rate).toBeNull();
    expect(sum.interview_rate).toBeNull();
    expect(sum.offer_rate).toBeNull();
    expect(sum.median_days_to_first_response).toBeNull();
  });

  it("computes exact rates, median, ever-reached funnel, sources, resumes, and tenant isolation", async () => {
    const cv1 = (await (
      await h.app.request("/api/v1/documents", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
        body: JSON.stringify({ kind: "resume", label: "CV-v1", url: "https://ex.com/1" }),
      })
    ).json()) as DocumentLink;

    // App 1: applied Dec 1, screening Dec 3 (+2d), interviewing Dec 5, rejected Dec 8 (ever-reached interviewing & response!)
    const a1 = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
        body: JSON.stringify({
          company: "Co1",
          title: "Role 1",
          source: "linkedin",
          applied_on: "2026-12-01",
          resume_document_id: cv1.id,
        }),
      })
    ).json()) as { id: string };
    // Backdate initial status_event to Dec 1
    await h.db
      .updateTable("status_events")
      .set({ occurred_at: new Date("2026-12-01T09:00:00Z") })
      .where("application_id", "=", a1.id)
      .execute();

    await h.app.request(`/api/v1/applications/${a1.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "screening", occurred_at: "2026-12-03T09:00:00Z" }),
    });
    await h.app.request(`/api/v1/applications/${a1.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "interviewing", occurred_at: "2026-12-05T09:00:00Z" }),
    });
    await h.app.request(`/api/v1/applications/${a1.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "rejected", occurred_at: "2026-12-08T09:00:00Z" }),
    });

    // App 2: applied Dec 1, rejected Dec 7 (+6d) -> counts as response, NOT interview
    const a2 = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
        body: JSON.stringify({
          company: "Co2",
          title: "Role 2",
          source: "referral",
          applied_on: "2026-12-01",
          resume_document_id: cv1.id,
        }),
      })
    ).json()) as { id: string };
    await h.db
      .updateTable("status_events")
      .set({ occurred_at: new Date("2026-12-01T09:00:00Z") })
      .where("application_id", "=", a2.id)
      .execute();
    await h.app.request(`/api/v1/applications/${a2.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "rejected", occurred_at: "2026-12-07T09:00:00Z" }),
    });

    // App 3: applied Dec 1, ghosted Dec 22 -> does NOT count as response
    const a3 = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
        body: JSON.stringify({
          company: "Co3",
          title: "Role 3",
          source: "linkedin",
          applied_on: "2026-12-01",
        }),
      })
    ).json()) as { id: string };
    await h.db
      .updateTable("status_events")
      .set({ occurred_at: new Date("2026-12-01T09:00:00Z") })
      .where("application_id", "=", a3.id)
      .execute();
    await h.app.request(`/api/v1/applications/${a3.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "ghosted", occurred_at: "2026-12-22T09:00:00Z" }),
    });

    const sum = (await (
      await h.app.request("/api/v1/analytics/summary?from=2026-11-01&to=2026-12-31", {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json()) as AnalyticsSummary;
    expect(sum.applied).toBe(3);
    expect(sum.responses).toBe(2);
    expect(sum.interviews).toBe(1);
    expect(sum.offers).toBe(0);
    expect(sum.response_rate).toBe(0.667);
    expect(sum.interview_rate).toBe(0.333);
    // Response times: 2d and 6d -> median 4d
    expect(sum.median_days_to_first_response).toBe(4);

    const funnel = (await (
      await h.app.request("/api/v1/analytics/funnel?from=2026-11-01&to=2026-12-31", {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json()) as { items: Array<{ stage: string; reached: number }> };
    const funnelMap = Object.fromEntries(funnel.items.map((i) => [i.stage, i.reached]));
    expect(funnelMap.applied).toBe(3);
    expect(funnelMap.screening).toBe(1);
    expect(funnelMap.interviewing).toBe(1);

    const sources = (await (
      await h.app.request("/api/v1/analytics/sources?from=2026-11-01&to=2026-12-31", {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json()) as { items: Array<{ source: string; applied: number; responses: number }> };
    expect(sources.items.find((s) => s.source === "linkedin")).toMatchObject({
      applied: 2,
      responses: 1,
    });

    const resumes = (await (
      await h.app.request("/api/v1/analytics/resumes?from=2026-11-01&to=2026-12-31", {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json()) as { items: Array<{ label: string; applied: number; responses: number }> };
    expect(resumes.items.find((r) => r.label === "CV-v1")).toMatchObject({
      applied: 2,
      responses: 2,
    });

    // User B sees 0 across all analytics
    const bSum = (await (
      await h.app.request("/api/v1/analytics/summary?from=2026-11-01&to=2026-12-31", {
        headers: { authorization: `Bearer ${tokenB}` },
      })
    ).json()) as AnalyticsSummary;
    expect(bSum.applied).toBe(0);
    expect(bSum.responses).toBe(0);
  });
});
