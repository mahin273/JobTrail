import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MotionConfig } from "framer-motion";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setAccessToken } from "../api/client.js";
import { ToastProvider } from "../components/Toast.js";
import { AuthProvider } from "../features/auth/AuthProvider.js";
import { CalendarPage } from "../features/calendar/CalendarPage.js";
import {
  addMonths,
  buildCalendarItems,
  getMonthGridDays,
  getWeekDays,
  toDayKey,
} from "../features/calendar/calendarUtils.js";
import { todayIsoLocal } from "../lib/dates.js";

const BASE = "http://localhost:5173";
const today = todayIsoLocal();
const [yr = 2026, mo = 12, dy = 4] = today.split("-").map(Number);
const midTodayUtc = new Date(Date.UTC(yr, mo - 1, dy, 10, 0, 0)).toISOString();

let doneCalls = 0;

const server = setupServer(
  http.get(`${BASE}/api/v1/healthz`, () => HttpResponse.json({ status: "ok" })),
  http.get(`${BASE}/api/v1/auth/config`, () =>
    HttpResponse.json({ allow_signup: false, neon_auth_enabled: false, neon_auth_url: null }),
  ),
  http.get(`${BASE}/api/v1/me`, () =>
    HttpResponse.json({
      id: "u1",
      email: "u@example.com",
      display_name: "Mahin",
      timezone: "UTC",
      followup_after_days: 7,
      stale_after_days: 21,
      digest_hour: 8,
      digest_enabled: true,
      telegram_linked: false,
      created_at: "2026-12-04T09:00:00Z",
    }),
  ),
  http.post(`${BASE}/api/v1/auth/refresh`, () =>
    HttpResponse.json({
      access_token: "test-jwt",
      expires_in: 900,
      user: {
        id: "u1",
        email: "u@example.com",
        display_name: "Mahin",
        timezone: "UTC",
        followup_after_days: 7,
        stale_after_days: 21,
        digest_hour: 8,
        digest_enabled: true,
        telegram_linked: false,
        created_at: "2026-12-04T09:00:00Z",
      },
    }),
  ),
  http.get(`${BASE}/api/v1/interviews`, () =>
    HttpResponse.json({
      items: [
        {
          id: "iv-1",
          application_id: "11111111-1111-1111-1111-111111111111",
          company_name: "Acme Corp",
          application_title: "Backend Engineer",
          round_no: 1,
          kind: "technical",
          scheduled_at: midTodayUtc,
          timezone: "UTC",
          duration_min: 45,
          mode: "video",
          location_or_link: "https://meet.example.com/room",
          contact_id: null,
          status: "scheduled",
          outcome: "pending",
          prep_notes: "",
          feedback_notes: "",
          created_at: midTodayUtc,
          updated_at: midTodayUtc,
        },
      ],
    }),
  ),
  http.get(`${BASE}/api/v1/reminders`, () =>
    HttpResponse.json({
      items: [
        {
          id: "rem-1",
          application_id: "11111111-1111-1111-1111-111111111111",
          interview_id: null,
          company_name: "Northstar Cloud",
          application_title: "SWE",
          kind: "follow_up",
          title: "Follow up — Northstar Cloud",
          due_at: midTodayUtc,
          done_at: null,
          resolution: null,
          dispatched_at: null,
          telegram_sent_at: null,
          created_at: midTodayUtc,
          updated_at: midTodayUtc,
        },
      ],
    }),
  ),
  http.get(`${BASE}/api/v1/applications`, () =>
    HttpResponse.json({
      items: [
        {
          id: "11111111-1111-1111-1111-111111111111",
          company: { id: "c1", name: "Acme Corp" },
          company_name_snapshot: "Acme Corp",
          title: "Backend Engineer",
          status: "interviewing",
          source: "linkedin",
          job_url: "",
          location: "Remote",
          work_mode: "remote",
          employment_type: null,
          salary_min: null,
          salary_max: null,
          salary_currency: null,
          salary_period: null,
          priority: 1,
          applied_on: today,
          deadline_on: today,
          resume_document_id: null,
          cover_letter_document_id: null,
          outcome_reason: "",
          closed_at: null,
          last_activity_at: midTodayUtc,
          archived_at: null,
          created_at: midTodayUtc,
          updated_at: midTodayUtc,
          tags: [],
          next_reminder: null,
        },
      ],
      total: 1,
      limit: 200,
      offset: 0,
    }),
  ),
  http.post(`${BASE}/api/v1/reminders/rem-1/done`, () => {
    doneCalls += 1;
    return HttpResponse.json({ ok: true });
  }),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  setAccessToken(null);
  doneCalls = 0;
});
afterAll(() => server.close());

describe("calendarUtils", () => {
  it("computes 7-day week and valid month grids", () => {
    const monthDays = getMonthGridDays("2026-12-04");
    expect(monthDays.length === 35 || monthDays.length === 42).toBe(true);
    expect(monthDays).toContain("2026-12-01");
    expect(monthDays).toContain("2026-12-31");

    const week = getWeekDays("2026-12-04");
    expect(week).toHaveLength(7);
    expect(week[0]).toBe("2026-11-29");
    expect(week[6]).toBe("2026-12-05");

    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("merges interviews, deadlines, and reminders preserving deadline literal dayKey", () => {
    const dt = new Date(Date.UTC(2026, 11, 15, 14, 0, 0));
    expect(toDayKey(dt, "UTC")).toBe("2026-12-15");

    const items = buildCalendarItems({
      interviews: [],
      applications: [
        {
          id: "a1",
          company: { id: "c1", name: "Beta" },
          company_name_snapshot: "Beta",
          title: "Role",
          status: "applied",
          source: "linkedin",
          job_url: "",
          location: "",
          work_mode: null,
          employment_type: null,
          salary_min: null,
          salary_max: null,
          salary_currency: null,
          salary_period: null,
          priority: 2,
          applied_on: "2026-12-01",
          deadline_on: "2026-12-20",
          resume_document_id: null,
          cover_letter_document_id: null,
          outcome_reason: "",
          closed_at: null,
          last_activity_at: "2026-12-01T00:00:00Z",
          archived_at: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          tags: [],
          next_reminder: null,
        },
      ],
      reminders: [],
      userTimeZone: "America/Los_Angeles",
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.dayKey).toBe("2026-12-20");
    expect(items[0]?.kind).toBe("deadline");
  });
});

describe("CalendarPage", () => {
  it("renders Month, Week, and Agenda views with interviews, deadlines, and reminders", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MotionConfig reducedMotion="always">
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={["/calendar"]}>
            <AuthProvider>
              <ToastProvider>
                <CalendarPage />
              </ToastProvider>
            </AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>
      </MotionConfig>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Follow up — Northstar Cloud").length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("Acme Corp — Backend Engineer").length).toBeGreaterThan(0);

    // Switch to Week view
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Week" }));
    await screen.findAllByText("Free");

    // Switch to Agenda view and mark reminder done once transition completes
    await user.click(screen.getByRole("tab", { name: "Agenda" }));
    await waitFor(() => {
      expect(screen.queryAllByText("Free")).toHaveLength(0);
    });
    const doneBtn = await screen.findByRole("button", { name: "Done" });
    await user.click(doneBtn);
    await waitFor(() => expect(doneCalls).toBe(1));
  });
});
