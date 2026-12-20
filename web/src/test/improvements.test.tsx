import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "../components/CommandPalette.js";
import { ToastProvider } from "../components/Toast.js";
import { analyzeRecruiterEmail } from "../features/detail/emailParser.js";
import { OfferCompareDialog } from "../features/table/OfferCompareDialog.js";
import { applyTheme, getStoredTheme } from "../lib/theme.js";

const BASE = "http://localhost:5173";

const server = setupServer(
  http.get(`${BASE}/api/v1/applications`, () =>
    HttpResponse.json({
      items: [
        {
          id: "app-1",
          company: { id: "c-1", name: "Beta Systems" },
          company_name_snapshot: "Beta Systems",
          title: "Backend Engineer",
          status: "interviewing",
          source: "linkedin",
          job_url: "https://example.com/1",
          location: "Remote",
          work_mode: "remote",
          employment_type: "full_time",
          salary_min: 100000,
          salary_max: 120000,
          salary_currency: "USD",
          salary_period: "year",
          priority: 1,
          applied_on: "2026-12-01",
          deadline_on: null,
          resume_document_id: null,
          cover_letter_document_id: null,
          outcome_reason: "",
          closed_at: null,
          last_activity_at: "2026-12-05T10:00:00Z",
          archived_at: null,
          created_at: "2026-12-01T10:00:00Z",
          updated_at: "2026-12-05T10:00:00Z",
          tags: [],
          next_reminder: null,
        },
      ],
      total: 1,
      limit: 200,
      offset: 0,
    }),
  ),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("analyzeRecruiterEmail", () => {
  it("detects rejection and offer keywords deterministically", () => {
    const rej = analyzeRecruiterEmail(
      "Thank you for applying. Unfortunately we are not moving forward with your application.",
    );
    expect(rej.suggestedStatus).toBe("rejected");
    expect(rej.evidence).toBe("unfortunately");

    const offer = analyzeRecruiterEmail("We are pleased to offer you the Software Engineer role.");
    expect(offer.suggestedStatus).toBe("offer");
    expect(offer.evidence).toBe("pleased to offer");
  });

  it("distinguishes recruiter screening from technical interviewing and extracts link + datetime", () => {
    const res = analyzeRecruiterEmail(
      "Hi, can you share your availability for an introductory call with our recruiter on 10 Dec 2026 at 3 pm? Join at https://meet.google.com/abc-defg-hij",
    );
    expect(res.suggestedStatus).toBe("screening");
    expect(res.meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
    expect(res.suggestedDateTimeLocal).toBe("2026-12-10T15:00");
  });

  it("detects assessment and acknowledgment emails", () => {
    const oa = analyzeRecruiterEmail("Please complete this HackerRank coding test within 72 hours.");
    expect(oa.suggestedStatus).toBe("assessment");

    const ack = analyzeRecruiterEmail("We have received your application for Backend Engineer.");
    expect(ack.suggestedStatus).toBeNull();
    expect(ack.evidence).toBe("received your application");
  });
});

describe("CommandPalette", () => {
  it("filters loaded applications by search query", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter>
            <CommandPalette
              open
              onClose={vi.fn()}
              onOpenQuickAdd={vi.fn()}
              onOpenShortcuts={vi.fn()}
            />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    await screen.findByText("Beta Systems — Backend Engineer");
    const input = screen.getByLabelText("Command palette search");
    await userEvent.type(input, "Beta");
    expect(screen.getByText("Beta Systems — Backend Engineer")).toBeInTheDocument();
  });
});

describe("OfferCompareDialog", () => {
  it("annualizes monthly compensation cleanly", () => {
    render(
      <MemoryRouter>
        <OfferCompareDialog
          open
          onClose={vi.fn()}
          offers={[
            {
              id: "offer-1",
              company: { id: "c1", name: "Nova Labs" },
              company_name_snapshot: "Nova Labs",
              title: "Platform Engineer",
              status: "offer",
              source: "referral",
              job_url: "",
              location: "Dhaka",
              work_mode: "hybrid",
              employment_type: "full_time",
              salary_min: 100000,
              salary_max: 120000,
              salary_currency: "BDT",
              salary_period: "month",
              priority: 1,
              applied_on: "2026-12-01",
              deadline_on: "2026-12-30",
              resume_document_id: null,
              cover_letter_document_id: null,
              outcome_reason: "",
              closed_at: null,
              last_activity_at: "2026-12-05T10:00:00Z",
              archived_at: null,
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-05T10:00:00Z",
              tags: [],
              next_reminder: null,
            },
          ]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("BDT 1,200,000–1,440,000 / yr")).toBeInTheDocument();
  });
});

describe("Theme persistence", () => {
  it("applies light and dark classes cleanly", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    try {
      applyTheme("light");
      expect(document.documentElement.classList.contains("light")).toBe(true);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(getStoredTheme()).toBe("light");

      applyTheme("dark");
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.classList.contains("light")).toBe(false);
      expect(getStoredTheme()).toBe("dark");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
