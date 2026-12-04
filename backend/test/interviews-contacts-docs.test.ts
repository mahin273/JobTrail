import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ApplicationDetail, Contact, DocumentLink, Interview } from "@jobtrail/contracts";
import { createAndLoginUser, createTestHarness, resetDatabase } from "./helpers.js";

describe("Interviews, contacts, and documents", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let token: string;
  let tokenB: string;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
    token = (await createAndLoginUser(h.app, "m6-owner@example.com")).accessToken;
    tokenB = (await createAndLoginUser(h.app, "m6-other@example.com")).accessToken;
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("creates, reschedules, and cancels interviews with -24h/-2h reminders", async () => {
    const appObj = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ company: "Acme", title: "Backend Dev" }),
      })
    ).json()) as ApplicationDetail;

    // Schedule interview 48h in future -> creates both iv24 and iv2
    const ivRes = await h.app.request(`/api/v1/applications/${appObj.id}/interviews`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        round_no: 1,
        kind: "technical",
        scheduled_at: "2026-12-06T09:00:00Z",
        timezone: "Asia/Dhaka",
        duration_min: 60,
        mode: "video",
        location_or_link: "https://meet.example.com/abc",
        prep_notes: "Review SQL indexes",
      }),
    });
    expect(ivRes.status).toBe(201);
    const iv = (await ivRes.json()) as Interview;
    expect(iv.suggest_status_interviewing).toBe(true);

    let ivReminders = await h.db
      .selectFrom("reminders")
      .selectAll()
      .where("interview_id", "=", iv.id)
      .orderBy("due_at", "asc")
      .execute();
    expect(ivReminders.length).toBe(2);
    expect(ivReminders[0]?.due_at.toISOString()).toBe("2026-12-05T09:00:00.000Z");
    expect(ivReminders[1]?.due_at.toISOString()).toBe("2026-12-06T07:00:00.000Z");

    // Reschedule to 5 hours in future -> iv24 is in past (deleted), iv2 kept & updated
    const resched = await h.app.request(`/api/v1/interviews/${iv.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ scheduled_at: "2026-12-04T14:00:00Z" }),
    });
    expect(resched.status).toBe(200);

    ivReminders = await h.db
      .selectFrom("reminders")
      .selectAll()
      .where("interview_id", "=", iv.id)
      .execute();
    expect(ivReminders.length).toBe(1);
    expect(ivReminders[0]?.auto_key).toBe(`iv2:${iv.id}`);
    expect(ivReminders[0]?.due_at.toISOString()).toBe("2026-12-04T12:00:00.000Z");

    // Cancel interview -> removes open reminders
    const cancelRes = await h.app.request(`/api/v1/interviews/${iv.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    expect(cancelRes.status).toBe(200);
    ivReminders = await h.db
      .selectFrom("reminders")
      .selectAll()
      .where("interview_id", "=", iv.id)
      .execute();
    expect(ivReminders.length).toBe(0);
  });

  it("manages contacts and documents with default toggling and cross-tenant isolation", async () => {
    const contactA = (await (
      await h.app.request("/api/v1/contacts", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          name: "Rina Recruiter",
          role_title: "Talent Lead",
          email: "rina@acme.example.com",
        }),
      })
    ).json()) as Contact;

    const contactB = (await (
      await h.app.request("/api/v1/contacts", {
        method: "POST",
        headers: { authorization: `Bearer ${tokenB}`, "content-type": "application/json" },
        body: JSON.stringify({ name: "Bob Foreign" }),
      })
    ).json()) as Contact;

    // Documents default toggle
    const d1 = (await (
      await h.app.request("/api/v1/documents", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          kind: "resume",
          label: "CV v1",
          url: "https://drive.example.com/cv1",
          is_default: true,
        }),
      })
    ).json()) as DocumentLink;
    expect(d1.is_default).toBe(true);

    const d2 = (await (
      await h.app.request("/api/v1/documents", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          kind: "resume",
          label: "CV v2",
          url: "https://drive.example.com/cv2",
          is_default: true,
        }),
      })
    ).json()) as DocumentLink;
    expect(d2.is_default).toBe(true);

    const docsList = (await (
      await h.app.request("/api/v1/documents?kind=resume", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).json()) as { items: DocumentLink[] };
    expect(docsList.items.find((x) => x.id === d1.id)?.is_default).toBe(false);
    expect(docsList.items.find((x) => x.id === d2.id)?.is_default).toBe(true);

    const appObj = (await (
      await h.app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          company: "Beta",
          title: "SWE",
          resume_document_id: d2.id,
        }),
      })
    ).json()) as ApplicationDetail;
    expect(appObj.resume_document?.id).toBe(d2.id);

    // Link own contact succeeds
    const linkOk = await h.app.request(`/api/v1/applications/${appObj.id}/contacts`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        contacts: [{ contact_id: contactA.id, relationship: "recruiter" }],
      }),
    });
    expect(linkOk.status).toBe(200);

    // Linking user B's contact fails with 404
    const linkBad = await h.app.request(`/api/v1/applications/${appObj.id}/contacts`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        contacts: [{ contact_id: contactB.id, relationship: "recruiter" }],
      }),
    });
    expect(linkBad.status).toBe(404);
  });
});
