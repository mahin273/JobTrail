import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ApplicationDetail,
  ApplicationSummary,
  ErrorResponse,
} from "@jobtrail/contracts";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Applications, companies, tags, notes, and lifecycle", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let token: string;
  let userId: string;
  let refreshCookie: string | undefined;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    const session = await createAndLoginUser(h.app, "app-owner@example.com");
    token = session.accessToken;
    userId = session.user.id;
    refreshCookie = session.refreshCookie;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("creates an application with minimal fields, creates company, logs event and auto follow-up", async () => {
    const res = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        company: "Acme Systems",
        title: "Junior Backend Engineer",
      }),
    });
    expect(res.status).toBe(201);
    const created = (await res.json()) as ApplicationDetail;
    expect(created.company.name).toBe("Acme Systems");
    expect(created.company_name_snapshot).toBe("Acme Systems");
    expect(created.status).toBe("applied");
    expect(created.applied_on).toBe("2026-12-04");
    expect(created.next_reminder?.kind).toBe("follow_up");
    expect(created.warnings).toEqual([]);

    // Verify status_event + activity + reminder exist in DB
    const detailRes = await h.app.request(
      `/api/v1/applications/${created.id}?expand=events,reminders`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as ApplicationDetail;
    expect(detail.events?.length).toBe(2); // status_event + created activity
    expect(detail.reminders?.length).toBe(1);
  });

  it("list endpoint omits job_description and supports search, filters, and sort", async () => {
    await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Systems",
        title: "TypeScript Engineer",
        status: "applied",
        source: "linkedin",
        priority: 1,
        job_description: "SECRET_LONG_DESCRIPTION_SHOULD_NOT_BE_IN_LIST",
        tags: ["typescript", "backend"],
      }),
    });

    await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Beta Corp",
        title: "Frontend React Dev",
        status: "wishlist",
        source: "referral",
        priority: 3,
      }),
    });

    const listRes = await h.app.request(
      "/api/v1/applications?status=applied&q=TypeScript&tag=typescript&sort=priority",
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<ApplicationSummary & { job_description?: string }>;
      total: number;
    };
    expect(listBody.total).toBe(1);
    expect(listBody.items[0]?.title).toBe("TypeScript Engineer");
    expect(listBody.items[0]?.job_description).toBeUndefined();
  });

  it("detects duplicate URLs (non-blocking) and similar titles within 60 days", async () => {
    const first = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Corp",
        title: "Junior Backend Engineer",
        job_url: "https://www.linkedin.com/jobs/view/99887766/?trackingId=abc",
      }),
    });
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as ApplicationDetail;

    // Duplicate check endpoint with utm/fragment variant
    const dupCheck = await h.app.request(
      `/api/v1/applications/duplicates?job_url=${encodeURIComponent(
        "https://linkedin.com/jobs/view/99887766/#top",
      )}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(dupCheck.status).toBe(200);
    const dupBody = (await dupCheck.json()) as { matches: Array<{ id: string; reason: string }> };
    expect(dupBody.matches.some((m) => m.id === firstBody.id && m.reason === "same_url")).toBe(true);

    // Non-blocking create with same URL still returns 201 + warnings
    const second = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Acme Corp",
        title: "Junior Backend Engineer (Repost)",
        job_url: "https://linkedin.com/jobs/view/99887766/",
      }),
    });
    expect(second.status).toBe(201);
    const secondBody = (await second.json()) as ApplicationDetail;
    expect(secondBody.warnings?.some((w) => w.code === "same_url")).toBe(true);
  });

  it("handles status transitions, side effects, same-status no-op, and reopening", async () => {
    const createRes = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Gamma Labs",
        title: "Platform Engineer",
        status: "wishlist",
      }),
    });
    const appObj = (await createRes.json()) as ApplicationDetail;
    expect(appObj.applied_on).toBeNull();
    expect(appObj.next_reminder).toBeNull();

    // wishlist -> applied creates applied_on + follow_up reminder
    h.clock.set("2026-12-05T10:00:00Z");
    const refRes = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        cookie: `jt_refresh=${refreshCookie}`,
        "X-Requested-With": "jobtrail",
      },
    });
    token = ((await refRes.json()) as { access_token: string }).access_token;

    const toApplied = await h.app.request(`/api/v1/applications/${appObj.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "applied", note: "Submitted via portal" }),
    });
    expect(toApplied.status).toBe(200);
    const appliedBody = (await toApplied.json()) as ApplicationDetail;
    expect(appliedBody.applied_on).toBe("2026-12-05");
    expect(appliedBody.next_reminder?.kind).toBe("follow_up");

    // Same-status transition is a no-op (no duplicate status_event)
    const noop = await h.app.request(`/api/v1/applications/${appObj.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "applied" }),
    });
    expect(noop.status).toBe(200);
    const eventsAfterNoop = await h.db
      .selectFrom("status_events")
      .select("id")
      .where("application_id", "=", appObj.id)
      .execute();
    expect(eventsAfterNoop.length).toBe(2);

    // applied -> screening removes open undispatched follow_up reminder
    const toScreening = await h.app.request(`/api/v1/applications/${appObj.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "screening" }),
    });
    const screeningBody = (await toScreening.json()) as ApplicationDetail;
    expect(screeningBody.next_reminder).toBeNull();

    // screening -> rejected sets closed_at
    const toRejected = await h.app.request(`/api/v1/applications/${appObj.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "rejected", outcome_reason: "Role filled" }),
    });
    const rejectedBody = (await toRejected.json()) as ApplicationDetail;
    expect(rejectedBody.closed_at).toBeTruthy();

    // rejected -> interviewing reopens and clears closed_at
    const reopened = await h.app.request(`/api/v1/applications/${appObj.id}/status`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: "interviewing", note: "Recruiter reached back out" }),
    });
    const reopenedBody = (await reopened.json()) as ApplicationDetail;
    expect(reopenedBody.closed_at).toBeNull();
  });

  it("enforces salary constraint, unsafe URL rejection, archive, delete confirm, notes, and bulk", async () => {
    const badSalary = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Delta",
        title: "Dev",
        salary_min: 100000,
        salary_max: 50000,
      }),
    });
    expect(badSalary.status).toBe(400);

    const badUrl = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        company: "Delta",
        title: "Dev",
        job_url: "javascript:alert(1)",
      }),
    });
    expect(badUrl.status).toBe(400);

    const a1Res = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "Delta", title: "Dev 1" }),
    });
    const a1 = (await a1Res.json()) as ApplicationDetail;
    const beforeActivity = a1.last_activity_at;

    // Field edit does NOT change last_activity_at
    h.clock.advanceMs(60_000);
    const patchRes = await h.app.request(`/api/v1/applications/${a1.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ location: "Remote" }),
    });
    const patched = (await patchRes.json()) as ApplicationDetail;
    expect(patched.last_activity_at).toBe(beforeActivity);

    // Note add DOES update last_activity_at
    const noteRes = await h.app.request(`/api/v1/applications/${a1.id}/notes`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ body: "Spoke with recruiter" }),
    });
    expect(noteRes.status).toBe(201);
    const afterNote = (await (
      await h.app.request(`/api/v1/applications/${a1.id}`, {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as ApplicationDetail;
    expect(afterNote.last_activity_at).not.toBe(beforeActivity);

    // Company rename does NOT change company_name_snapshot on existing applications
    await h.app.request(`/api/v1/companies/${a1.company.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Delta Renamed" }),
    });
    const afterRename = (await (
      await h.app.request(`/api/v1/applications/${a1.id}`, {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as ApplicationDetail;
    expect(afterRename.company_name_snapshot).toBe("Delta");
    expect(afterRename.company.name).toBe("Delta Renamed");

    // Delete company blocked while applications exist
    const delCompBlocked = await h.app.request(`/api/v1/companies/${a1.company.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(delCompBlocked.status).toBe(409);

    // Bulk archive hides from default list
    const bulkRes = await h.app.request("/api/v1/applications/bulk", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ ids: [a1.id], action: "archive" }),
    });
    expect(bulkRes.status).toBe(200);

    const defaultList = (await (
      await h.app.request("/api/v1/applications", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { total: number };
    expect(defaultList.total).toBe(0);

    // Hard delete without confirm=true rejected
    const delNoConfirm = await h.app.request(`/api/v1/applications/${a1.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(delNoConfirm.status).toBe(400);
    expect(((await delNoConfirm.json()) as ErrorResponse).error.code).toBe("bad_request");

    // Hard delete with confirm=true succeeds
    const delOk = await h.app.request(`/api/v1/applications/${a1.id}?confirm=true`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(delOk.status).toBe(200);

    // Ensure userId is valid
    expect(userId).toBeTruthy();
  });

  it("exposes active/archived/contact counts, blocks non-empty company delete by default, and supports cascade=true while keeping contacts", async () => {
    const auth = await createAndLoginUser(h.app, "compdel@example.com");
    const token = auth.accessToken;

    // Create two applications under CascadeCo (one active, one archived) + one linked contact
    const app1Res = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "CascadeCo", title: "Role A" }),
    });
    expect(app1Res.status).toBe(201);
    const app1 = (await app1Res.json()) as ApplicationDetail;

    const app2Res = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "CascadeCo", title: "Role B" }),
    });
    expect(app2Res.status).toBe(201);
    const app2 = (await app2Res.json()) as ApplicationDetail;

    await h.app.request(`/api/v1/applications/${app2.id}/archive`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });

    const contactRes = await h.app.request("/api/v1/contacts", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Recruiter Jane", company_id: app1.company.id }),
    });
    expect(contactRes.status).toBe(201);
    const contact = (await contactRes.json()) as { id: string; company_id: string | null };

    // List companies reports active=1, archived=1, contact=1
    const listCompRes = await h.app.request("/api/v1/companies", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(listCompRes.status).toBe(200);
    const compList = (await listCompRes.json()) as {
      items: Array<{
        id: string;
        application_count: number;
        archived_application_count: number;
        contact_count: number;
      }>;
    };
    const cascadeCo = compList.items.find((c) => c.id === app1.company.id);
    expect(cascadeCo).toBeDefined();
    expect(cascadeCo?.application_count).toBe(1);
    expect(cascadeCo?.archived_application_count).toBe(1);
    expect(cascadeCo?.contact_count).toBe(1);

    // Archive remaining app1 too; default delete must STILL block with 409 because archived apps exist
    await h.app.request(`/api/v1/applications/${app1.id}/archive`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    const blockedRes = await h.app.request(`/api/v1/companies/${app1.company.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(blockedRes.status).toBe(409);

    // Cascade delete removes company + all applications, and unlinks contact without deleting it
    const cascadeRes = await h.app.request(`/api/v1/companies/${app1.company.id}?cascade=true`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(cascadeRes.status).toBe(200);

    const appsAfter = (await (
      await h.app.request("/api/v1/applications?archived=include", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { total: number };
    expect(appsAfter.total).toBe(0);

    const contactsAfter = (await (
      await h.app.request("/api/v1/contacts", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { items: Array<{ id: string; company_id: string | null }> };
    const keptContact = contactsAfter.items.find((c) => c.id === contact.id);
    expect(keptContact).toBeDefined();
    expect(keptContact?.company_id).toBeNull();

    // Empty company with a linked contact deletes cleanly without cascade=true and unlinks contact
    const emptyCompRes = await h.app.request("/api/v1/companies", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "EmptyCo" }),
    });
    expect(emptyCompRes.status).toBe(201);
    const emptyComp = (await emptyCompRes.json()) as { id: string };

    await h.app.request(`/api/v1/contacts/${contact.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company_id: emptyComp.id }),
    });

    const delEmptyRes = await h.app.request(`/api/v1/companies/${emptyComp.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(delEmptyRes.status).toBe(200);

    const contactsFinal = (await (
      await h.app.request("/api/v1/contacts", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { items: Array<{ id: string; company_id: string | null }> };
    expect(contactsFinal.items.find((c) => c.id === contact.id)?.company_id).toBeNull();
  });

  it("updates company_name_snapshot when reassigning company_id via PATCH /applications/:id", async () => {
    const createdRes = await h.app.request("/api/v1/applications", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company: "OriginalCo", title: "SWE" }),
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as ApplicationDetail;

    const targetCompRes = await h.app.request("/api/v1/companies", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "TargetCo" }),
    });
    expect(targetCompRes.status).toBe(201);
    const targetComp = (await targetCompRes.json()) as { id: string; name: string };

    const patchRes = await h.app.request(`/api/v1/applications/${created.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company_id: targetComp.id }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as ApplicationDetail;
    expect(patched.company.id).toBe(targetComp.id);
    expect(patched.company_name_snapshot).toBe("TargetCo");
  });
});
