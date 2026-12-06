import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ApplicationDetail, Contact, DocumentLink, Interview } from "@jobtrail/contracts";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/logger/logger.js";
import type { DocumentStorage } from "../src/modules/documents/storage.js";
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

  it("supports direct PDF upload presign, PDF magic-byte verification, download URL, and S3 cleanup on delete", async () => {
    const objects = new Map<string, { sizeBytes: number; isPdf: boolean }>();
    const deletedKeys: string[] = [];
    const fakeStorage: DocumentStorage = {
      isConfigured: true,
      async ensureBucketCors() {},
      async createPresignedPutUrl({ key }) {
        return `https://s3.example.test/put/${encodeURIComponent(key)}`;
      },
      async createPresignedGetUrl({ key, fileName }) {
        return `https://s3.example.test/get/${encodeURIComponent(key)}?name=${encodeURIComponent(fileName)}`;
      },
      async inspectPdfObject(key) {
        return objects.get(key) ?? null;
      },
      async deleteObject(key) {
        deletedKeys.push(key);
        objects.delete(key);
      },
    };

    const appWithStorage = createApp({
      db: h.db,
      env: h.env,
      clock: h.clock,
      logger: createLogger("error"),
      limiter: h.limiter,
      documentStorage: fakeStorage,
    });

    const userA = await createAndLoginUser(appWithStorage, "pdf-a@example.com");
    const userB = await createAndLoginUser(appWithStorage, "pdf-b@example.com");

    // 1. Default app without S3 configured reports storage_enabled: false and returns 503 on upload-url
    const noStorageList = (await (
      await h.app.request("/api/v1/documents", {
        headers: { authorization: `Bearer ${userA.accessToken}` },
      })
    ).json()) as { storage_enabled?: boolean };
    expect(noStorageList.storage_enabled).toBe(false);

    const noStorageUpload = await h.app.request("/api/v1/documents/upload-url", {
      method: "POST",
      headers: {
        authorization: `Bearer ${userA.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        kind: "resume",
        label: "NoS3",
        file_name: "cv.pdf",
        content_type: "application/pdf",
        size_bytes: 1024,
      }),
    });
    expect(noStorageUpload.status).toBe(503);

    // 2. Storage-enabled flow rejects non-PDF content after upload & deletes S3 object
    const badPresignRes = await appWithStorage.request("/api/v1/documents/upload-url", {
      method: "POST",
      headers: {
        authorization: `Bearer ${userA.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        kind: "resume",
        label: "FakePDF",
        file_name: "fake.pdf",
        content_type: "application/pdf",
        size_bytes: 500,
      }),
    });
    expect(badPresignRes.status).toBe(201);
    const badPresign = (await badPresignRes.json()) as {
      document_id: string;
      upload_url: string;
    };
    const badKey = decodeURIComponent(badPresign.upload_url.split("/put/")[1]!);
    objects.set(badKey, { sizeBytes: 500, isPdf: false });

    const badConfirm = await appWithStorage.request(
      `/api/v1/documents/${badPresign.document_id}/confirm`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${userA.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      },
    );
    expect(badConfirm.status).toBe(400);
    expect(deletedKeys).toContain(badKey);

    // 3. Valid PDF upload stays hidden while pending, then confirms cleanly
    const presignRes = await appWithStorage.request("/api/v1/documents/upload-url", {
      method: "POST",
      headers: {
        authorization: `Bearer ${userA.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        kind: "resume",
        label: "Backend-CV-v1",
        file_name: "Backend_CV.pdf",
        content_type: "application/pdf",
        size_bytes: 2048,
      }),
    });
    expect(presignRes.status).toBe(201);
    const presign = (await presignRes.json()) as { document_id: string; upload_url: string };
    const key = decodeURIComponent(presign.upload_url.split("/put/")[1]!);

    const pendingList = (await (
      await appWithStorage.request("/api/v1/documents", {
        headers: { authorization: `Bearer ${userA.accessToken}` },
      })
    ).json()) as { items: DocumentLink[]; storage_enabled?: boolean };
    expect(pendingList.storage_enabled).toBe(true);
    expect(pendingList.items).toHaveLength(0);

    objects.set(key, { sizeBytes: 2048, isPdf: true });
    const confirmRes = await appWithStorage.request(
      `/api/v1/documents/${presign.document_id}/confirm`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${userA.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ is_default: true }),
      },
    );
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()) as DocumentLink;
    expect(confirmed.has_file).toBe(true);
    expect(confirmed.file_name).toBe("Backend_CV.pdf");
    expect(confirmed.size_bytes).toBe(2048);
    expect(confirmed.is_default).toBe(true);

    // 4. Download URL works for owner and returns 404 for another user
    const dlOk = await appWithStorage.request(
      `/api/v1/documents/${confirmed.id}/download-url`,
      { headers: { authorization: `Bearer ${userA.accessToken}` } },
    );
    expect(dlOk.status).toBe(200);
    const dlBody = (await dlOk.json()) as { url: string };
    expect(dlBody.url).toContain("https://s3.example.test/get/");

    const dlForbidden = await appWithStorage.request(
      `/api/v1/documents/${confirmed.id}/download-url`,
      { headers: { authorization: `Bearer ${userB.accessToken}` } },
    );
    expect(dlForbidden.status).toBe(404);

    // 5. Delete removes DB row and S3 object
    const delRes = await appWithStorage.request(`/api/v1/documents/${confirmed.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(delRes.status).toBe(200);
    expect(deletedKeys).toContain(key);
  });
});
