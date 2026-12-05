import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { apiFetch, setAccessToken } from "../api/client.js";
import { ToastProvider } from "../components/Toast.js";
import { WakingBanner } from "../components/WakingBanner.js";
import { ApplicationFormModal } from "../features/applications/ApplicationFormModal.js";
import { BoardPage } from "../features/board/BoardPage.js";
import { CompaniesPage } from "../features/companies/CompaniesPage.js";
import { TablePage } from "../features/table/TablePage.js";

const sampleApp = {
  id: "11111111-1111-1111-1111-111111111111",
  company: { id: "22222222-2222-2222-2222-222222222222", name: "Acme Corp" },
  company_name_snapshot: "Acme Corp",
  title: "Junior Backend Engineer",
  status: "applied" as const,
  source: "linkedin",
  job_url: "https://example.com/jobs/1",
  location: "Dhaka",
  work_mode: "hybrid" as const,
  employment_type: "full_time" as const,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  priority: 1,
  applied_on: "2026-12-04",
  deadline_on: null,
  resume_document_id: null,
  cover_letter_document_id: null,
  outcome_reason: "",
  closed_at: null,
  last_activity_at: "2026-12-04T09:00:00Z",
  archived_at: null,
  created_at: "2026-12-04T09:00:00Z",
  updated_at: "2026-12-04T09:00:00Z",
  tags: [],
  next_reminder: null,
};

let statusCalls = 0;

const BASE = "http://localhost:5173";

const server = setupServer(
  http.get(`${BASE}/api/v1/applications`, ({ request }) => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q");
    const items = q && !sampleApp.company_name_snapshot.toLowerCase().includes(q.toLowerCase())
      ? []
      : [sampleApp];
    return HttpResponse.json({ items, total: items.length, limit: 50, offset: 0 });
  }),
  http.get(`${BASE}/api/v1/tags`, () => HttpResponse.json({ items: [] })),
  http.get(`${BASE}/api/v1/companies`, () => HttpResponse.json({ items: [], total: 0 })),
  http.get(`${BASE}/api/v1/applications/duplicates`, () =>
    HttpResponse.json({
      matches: [
        {
          id: sampleApp.id,
          reason: "same_url",
          title: sampleApp.title,
          company: "Acme Corp",
          applied_on: "2026-12-04",
        },
      ],
    }),
  ),
  http.post(`${BASE}/api/v1/applications/:id/status`, () => {
    statusCalls += 1;
    return HttpResponse.json(
      { error: { code: "internal", message: "Server error", request_id: "req1" } },
      { status: 500 },
    );
  }),
  http.post(`${BASE}/api/v1/auth/refresh`, () =>
    HttpResponse.json({
      access_token: "fresh-jwt-token",
      expires_in: 900,
      user: {
        id: "u1",
        email: "u@example.com",
        display_name: "Mahin",
        timezone: "Asia/Dhaka",
        followup_after_days: 7,
        stale_after_days: 21,
        digest_hour: 8,
        digest_enabled: true,
        created_at: "2026-12-04T09:00:00Z",
      },
    }),
  ),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  setAccessToken(null);
  statusCalls = 0;
});
afterAll(() => server.close());

function renderWithProviders(ui: React.ReactElement, initialPath = "/") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("Web core MVP", () => {
  it("refreshes access token once on 401 and retries original request", async () => {
    setAccessToken("expired-token");
    let attempts = 0;
    server.use(
      http.get(`${BASE}/api/v1/protected-check`, ({ request }) => {
        attempts += 1;
        if (request.headers.get("authorization") === "Bearer expired-token") {
          return HttpResponse.json(
            { error: { code: "token_expired", message: "Expired", request_id: "r1" } },
            { status: 401 },
          );
        }
        return HttpResponse.json({ ok: true });
      }),
    );

    const res = await apiFetch<{ ok: boolean }>("/api/v1/protected-check");
    expect(res.ok).toBe(true);
    expect(attempts).toBe(2);
  });

  it("renders WakingBanner when waking and triggers Retry when unavailable", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <WakingBanner isWaking={true} serverUnavailable={false} onRetry={onRetry} />,
    );
    expect(screen.getByText(/Waking the server/)).toBeInTheDocument();

    rerender(<WakingBanner isWaking={false} serverUnavailable={true} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("rolls back optimistic board move when API returns 500", async () => {
    renderWithProviders(<BoardPage />);

    await screen.findByText("Acme Corp");
    const menuBtn = screen.getByRole("button", { name: /Move Acme Corp/i });
    await userEvent.click(menuBtn);
    await userEvent.click(screen.getByRole("menuitem", { name: "Interviewing" }));

    await waitFor(() => {
      expect(statusCalls).toBe(1);
      expect(screen.getByText(/Could not move Acme Corp/)).toBeInTheDocument();
    });
  });

  it("syncs table filters with URL search params and renders removable chips", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/applications" element={<TablePage />} />
      </Routes>,
      "/applications?q=NotMatching",
    );

    await screen.findByText(/No applications match these filters/);
    expect(screen.getByText("Search: NotMatching")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: /clear filters/i })[0]!);
    const matches = await screen.findAllByText("Acme Corp");
    expect(matches.length).toBeGreaterThan(0);
  });

  it("shows non-blocking duplicate warning inside Quick Add modal", async () => {
    renderWithProviders(<ApplicationFormModal open={true} onClose={() => {}} />);

    await userEvent.type(screen.getByLabelText(/Job URL/i), "https://example.com/jobs/1");
    await screen.findByText(/You already track a similar role/, {}, { timeout: 3000 });
  });

  it("deletes empty company directly and requires explicit opt-in cascade for company with applications", async () => {
    const deleteCalls: Array<{ id: string; cascade: string | null }> = [];
    server.use(
      http.get(`${BASE}/api/v1/companies`, () =>
        HttpResponse.json({
          items: [
            {
              id: "c1",
              name: "EmptyCo",
              website: "",
              careers_url: "",
              location: "",
              notes: "",
              application_count: 0,
              archived_application_count: 0,
              contact_count: 1,
              created_at: "2026-12-04T09:00:00Z",
              updated_at: "2026-12-04T09:00:00Z",
            },
            {
              id: "c2",
              name: "BusyCo",
              website: "",
              careers_url: "",
              location: "",
              notes: "",
              application_count: 1,
              archived_application_count: 2,
              contact_count: 1,
              created_at: "2026-12-04T09:00:00Z",
              updated_at: "2026-12-04T09:00:00Z",
            },
          ],
          total: 2,
          limit: 200,
          offset: 0,
        }),
      ),
      http.delete(`${BASE}/api/v1/companies/:id`, ({ params, request }) => {
        const url = new URL(request.url);
        deleteCalls.push({
          id: String(params.id),
          cascade: url.searchParams.get("cascade"),
        });
        return HttpResponse.json({ ok: true });
      }),
    );

    renderWithProviders(<CompaniesPage />);

    // 0-app company deletes without cascade=true
    const delEmptyBtn = await screen.findByRole("button", { name: "Delete EmptyCo" });
    await userEvent.click(delEmptyBtn);
    expect(screen.getByText(/1 linked contact will remain in Contacts without a company/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete company" }));
    await waitFor(() => {
      expect(deleteCalls).toContainEqual({ id: "c1", cascade: null });
    });

    // Company with active/archived apps blocks confirm button until cascade checkbox is checked
    const delBusyBtn = await screen.findByRole("button", { name: "Delete BusyCo" });
    await userEvent.click(delBusyBtn);
    const dialog = screen.getByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: "Delete company" });
    expect(confirmBtn).toBeDisabled();
    expect(within(dialog).getByText(/1 active/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 archived/i)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("checkbox"));
    expect(confirmBtn).toBeEnabled();
    await userEvent.click(confirmBtn);
    await waitFor(() => {
      expect(deleteCalls).toContainEqual({ id: "c2", cascade: "true" });
    });
  });
});
