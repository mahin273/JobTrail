import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ApplicationDetail, Company, Note, Tag } from "@jobtrail/contracts";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Tenant isolation and cross-user relation checks", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let tokenA: string;
  let userAId: string;
  let tokenB: string;
  let userBId: string;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    const a = await createAndLoginUser(h.app, "user-a@example.com");
    const b = await createAndLoginUser(h.app, "user-b@example.com");
    tokenA = a.accessToken;
    userAId = a.user.id;
    tokenB = b.accessToken;
    userBId = b.user.id;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("blocks user B from reading, updating, or deleting any of user A's resources (404)", async () => {
    const compRes = await h.app.request("/api/v1/companies", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "PrivateCo" }),
    });
    const compA = (await compRes.json()) as Company;

    const tagRes = await h.app.request("/api/v1/tags", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "secret-tag", color: "blue" }),
    });
    const tagA = (await tagRes.json()) as Tag;

    const appRes = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ company_id: compA.id, title: "Private Role" }),
    });
    const appA = (await appRes.json()) as ApplicationDetail;

    const noteRes = await h.app.request(`/api/v1/applications/${appA.id}/notes`, {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ body: "Confidential note" }),
    });
    const noteA = (await noteRes.json()) as Note;

    const cases: Array<{ method: string; path: string; body?: unknown }> = [
      { method: "GET", path: `/api/v1/applications/${appA.id}` },
      { method: "PATCH", path: `/api/v1/applications/${appA.id}`, body: { title: "Hijack" } },
      { method: "DELETE", path: `/api/v1/applications/${appA.id}?confirm=true` },
      { method: "POST", path: `/api/v1/applications/${appA.id}/status`, body: { to: "rejected" } },
      { method: "POST", path: `/api/v1/applications/${appA.id}/archive` },
      { method: "POST", path: `/api/v1/applications/${appA.id}/touch` },
      { method: "GET", path: `/api/v1/applications/${appA.id}/events` },
      { method: "PUT", path: `/api/v1/applications/${appA.id}/tags`, body: { tags: ["x"] } },
      { method: "POST", path: `/api/v1/applications/${appA.id}/notes`, body: { body: "Inject" } },
      { method: "PATCH", path: `/api/v1/notes/${noteA.id}`, body: { body: "Hijack note" } },
      { method: "DELETE", path: `/api/v1/notes/${noteA.id}` },
      { method: "GET", path: `/api/v1/companies/${compA.id}` },
      { method: "PATCH", path: `/api/v1/companies/${compA.id}`, body: { name: "Hijack Co" } },
      { method: "DELETE", path: `/api/v1/companies/${compA.id}` },
      { method: "PATCH", path: `/api/v1/tags/${tagA.id}`, body: { name: "hijack-tag" } },
      { method: "DELETE", path: `/api/v1/tags/${tagA.id}` },
      {
        method: "POST",
        path: "/api/v1/applications/bulk",
        body: { ids: [appA.id], action: "archive" },
      },
    ];

    for (const tc of cases) {
      const res = await h.app.request(tc.path, {
        method: tc.method,
        headers: {
          authorization: `Bearer ${tokenB}`,
          ...(tc.body ? { "content-type": "application/json" } : {}),
        },
        ...(tc.body ? { body: JSON.stringify(tc.body) } : {}),
      });
      expect(res.status, `${tc.method} ${tc.path} should return 404 for user B`).toBe(404);
    }

    // List endpoints never include A's rows for user B
    const bApps = (await (
      await h.app.request("/api/v1/applications", {
        headers: { authorization: `Bearer ${tokenB}` },
      })
    ).json()) as { items: unknown[]; total: number };
    expect(bApps.total).toBe(0);
    expect(bApps.items).toEqual([]);
  });

  it("prevents user A from attaching user B's company, document, or tag ids", async () => {
    const compB = (await (
      await h.app.request("/api/v1/companies", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenB}`, "content-type": "application/json" },
        body: JSON.stringify({ name: "UserB Corp" }),
      })
    ).json()) as Company;

    const tagB = (await (
      await h.app.request("/api/v1/tags", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenB}`, "content-type": "application/json" },
        body: JSON.stringify({ name: "userb-tag", color: "red" }),
      })
    ).json()) as Tag;

    const docB = await h.db
      .insertInto("documents")
      .values({
        user_id: userBId,
        kind: "resume",
        label: "UserB Resume",
        url: "https://example.com/cv.pdf",
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    // Attaching B's company fails
    const badComp = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ company_id: compB.id, title: "Should Fail" }),
    });
    expect(badComp.status).toBe(404);

    // Attaching B's document fails and creates nothing
    const badDoc = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "My Own Co",
        title: "Should Fail Too",
        resume_document_id: docB.id,
      }),
    });
    expect(badDoc.status).toBe(404);
    const aApps = await h.db
      .selectFrom("applications")
      .select("id")
      .where("user_id", "=", userAId)
      .execute();
    expect(aApps.length).toBe(0);

    // Create valid app for A, then try attaching B's tag
    const appA = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
        body: JSON.stringify({ company: "Valid Co", title: "Valid Role" }),
      })
    ).json()) as ApplicationDetail;

    const badTag = await h.app.request(`/api/v1/applications/${appA.id}/tags`, {
      method: "PUT",
      headers: { authorization: `Bearer ${tokenA}`, "content-type": "application/json" },
      body: JSON.stringify({ tag_ids: [tagB.id] }),
    });
    expect(badTag.status).toBe(404);
  });
});
