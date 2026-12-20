import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Quick capture endpoint (/capture)", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let jwtToken: string;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    jwtToken = (await createAndLoginUser(h.app, "capture@example.com")).accessToken;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("captures with PAT capture scope as wishlist, detects 409 duplicate, and allows force=true", async () => {
    const patRes = await h.app.request("/api/v1/tokens", {
      method: "POST",
      headers: { authorization: `Bearer ${jwtToken}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Ext", scopes: ["capture"] }),
    });
    const pat = ((await patRes.json()) as { token: string }).token;

    const first = await h.app.request("/api/v1/capture", {
      method: "POST",
      headers: { authorization: `Bearer ${pat}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Corp",
        title: "Software Engineer",
        job_url: "https://www.linkedin.com/jobs/view/5551234/?trackingId=xyz",
        html_snippet: "<div>ignored</div>",
      }),
    });
    expect(first.status).toBe(201);
    const created = (await first.json()) as { id: string; status: string };
    expect(created.status).toBe("wishlist");

    // Duplicate without force returns 409 with existing_id
    const dup = await h.app.request("/api/v1/capture", {
      method: "POST",
      headers: { authorization: `Bearer ${pat}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Corp",
        title: "Software Engineer",
        job_url: "https://linkedin.com/jobs/view/5551234/#details",
      }),
    });
    expect(dup.status).toBe(409);
    const dupBody = (await dup.json()) as { existing_id: string };
    expect(dupBody.existing_id).toBe(created.id);

    // Duplicate with force=true succeeds
    const forced = await h.app.request("/api/v1/capture", {
      method: "POST",
      headers: { authorization: `Bearer ${pat}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Corp",
        title: "Software Engineer",
        job_url: "https://linkedin.com/jobs/view/5551234/",
        status: "applied",
        force: true,
      }),
    });
    expect(forced.status).toBe(201);

    // GET /capture/check detects normalized URL duplicate with PAT scope
    const check = await h.app.request(
      `/api/v1/capture/check?job_url=${encodeURIComponent("https://linkedin.com/jobs/view/5551234/?ref=abc")}`,
      { headers: { authorization: `Bearer ${pat}` } },
    );
    expect(check.status).toBe(200);
    const checkBody = (await check.json()) as {
      matches: Array<{ id: string; reason: string; company: string }>;
    };
    expect(checkBody.matches.some((m) => m.id === created.id && m.reason === "same_url")).toBe(true);
  });
});
