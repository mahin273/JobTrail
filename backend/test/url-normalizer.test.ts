import { describe, expect, it } from "vitest";
import { computeJobUrlHash, normalizeJobUrl } from "../src/modules/applications/dedupe.js";
import { planStatusChange } from "../src/modules/applications/domain.js";

describe("URL normalizer", () => {
  it("normalizes utm params, tracking params, fragment, trailing slash, and case", () => {
    const a = normalizeJobUrl(
      "HTTPS://Careers.Example.com/jobs/123/?utm_source=linkedin&utm_medium=social&ref=abc&b=2&a=1#apply",
    );
    const b = normalizeJobUrl("https://careers.example.com/jobs/123?a=1&b=2&fbclid=xyz");
    expect(a).toBe("https://careers.example.com/jobs/123?a=1&b=2");
    expect(b).toBe(a);
    expect(computeJobUrlHash(a)).toEqual(computeJobUrlHash(b));
  });

  it("canonicalizes LinkedIn job view URLs regardless of tracking or trailing path", () => {
    const a = normalizeJobUrl(
      "https://www.linkedin.com/jobs/view/4123456789/?trackingId=xyz&refId=abc",
    );
    const b = normalizeJobUrl("https://linkedin.com/jobs/view/4123456789/extra?trk=foo");
    expect(a).toBe("https://www.linkedin.com/jobs/view/4123456789");
    expect(b).toBe(a);
  });
});

describe("Status side-effect planner", () => {
  it("sets applied_on and follow-up reminder at 09:00 user timezone on -> applied", () => {
    const plan = planStatusChange({
      fromStatus: "wishlist",
      toStatus: "applied",
      currentAppliedOn: null,
      now: new Date("2026-12-04T10:00:00Z"),
      timezone: "Asia/Dhaka", // UTC+6
      followupAfterDays: 7,
    });
    expect(plan.setAppliedOn).toBe("2026-12-04");
    expect(plan.upsertFollowupDueAt?.toISOString()).toBe("2026-12-11T03:00:00.000Z");
    expect(plan.deleteOpenFollowup).toBe(false);
  });

  it("handles DST timezone (America/New_York) when scheduling follow-up", () => {
    // 2026-03-06 + 7 days = 2026-03-13 (EDT = UTC-4, so 09:00 EDT = 13:00 UTC)
    const plan = planStatusChange({
      fromStatus: null,
      toStatus: "applied",
      currentAppliedOn: "2026-03-06",
      now: new Date("2026-03-06T15:00:00Z"),
      timezone: "America/New_York",
      followupAfterDays: 7,
    });
    expect(plan.upsertFollowupDueAt?.toISOString()).toBe("2026-03-13T13:00:00.000Z");
  });

  it("cancels open follow-up when leaving applied to screening", () => {
    const plan = planStatusChange({
      fromStatus: "applied",
      toStatus: "screening",
      currentAppliedOn: "2026-12-04",
      now: new Date("2026-12-05T10:00:00Z"),
      timezone: "Asia/Dhaka",
      followupAfterDays: 7,
    });
    expect(plan.deleteOpenFollowup).toBe(true);
    expect(plan.cancelAllOpenAutoReminders).toBe(false);
  });

  it("sets closed_at on closed status and clears it on reopen", () => {
    const closePlan = planStatusChange({
      fromStatus: "interviewing",
      toStatus: "rejected",
      currentAppliedOn: "2026-12-01",
      now: new Date("2026-12-10T10:00:00Z"),
      timezone: "Asia/Dhaka",
      followupAfterDays: 7,
    });
    expect(closePlan.setClosedAt).toBe("now");
    expect(closePlan.cancelAllOpenAutoReminders).toBe(true);

    const reopenPlan = planStatusChange({
      fromStatus: "rejected",
      toStatus: "interviewing",
      currentAppliedOn: "2026-12-01",
      now: new Date("2026-12-12T10:00:00Z"),
      timezone: "Asia/Dhaka",
      followupAfterDays: 7,
    });
    expect(reopenPlan.setClosedAt).toBe("null");
  });
});
