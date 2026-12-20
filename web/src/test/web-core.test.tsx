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
import { DocumentsPage } from "../features/documents/DocumentsPage.js";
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
  http.get(`${BASE}/api/v1/documents`, () => HttpResponse.json({ items: [] })),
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

  it("opens edit modal from TablePage and updates application fields, company, status, and tags", async () => {
    let patchBody: Record<string, unknown> | null = null;
    let statusBody: Record<string, unknown> | null = null;
    let tagsBody: Record<string, unknown> | null = null;
    let createdCompanyName: string | null = null;

    server.use(
      http.get(`${BASE}/api/v1/applications/:id`, () =>
        HttpResponse.json({
          ...sampleApp,
          job_description: "Initial JD text",
          notes: [],
          events: [],
          contacts: [],
        }),
      ),
      http.get(`${BASE}/api/v1/documents`, () => HttpResponse.json({ items: [] })),
      http.post(`${BASE}/api/v1/companies`, async ({ request }) => {
        const body = (await request.json()) as { name: string };
        createdCompanyName = body.name;
        return HttpResponse.json(
          {
            id: "33333333-3333-3333-3333-333333333333",
            name: body.name,
            website: "",
            careers_url: "",
            location: "",
            notes: "",
            created_at: "2026-12-04T09:00:00Z",
            updated_at: "2026-12-04T09:00:00Z",
          },
          { status: 201 },
        );
      }),
      http.patch(`${BASE}/api/v1/applications/:id`, async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...sampleApp,
          ...patchBody,
          job_description: String(patchBody.job_description ?? "Initial JD text"),
        });
      }),
      http.post(`${BASE}/api/v1/applications/:id/status`, async ({ request }) => {
        statusBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...sampleApp,
          status: statusBody.to,
          job_description: "Initial JD text",
        });
      }),
      http.put(`${BASE}/api/v1/applications/:id/tags`, async ({ request }) => {
        tagsBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ items: [] });
      }),
    );

    renderWithProviders(
      <Routes>
        <Route path="/applications" element={<TablePage />} />
      </Routes>,
      "/applications",
    );

    const editBtn = await screen.findByRole("button", {
      name: "Edit Acme Corp Junior Backend Engineer",
    });
    await userEvent.click(editBtn);

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Job description snapshot")).toHaveValue(
        "Initial JD text",
      );
    });

    const companyInput = within(dialog).getByLabelText("Company *");
    await userEvent.clear(companyInput);
    await userEvent.type(companyInput, "NewCo Labs");

    const titleInput = within(dialog).getByLabelText("Role title *");
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Senior Backend Engineer");

    const appliedInput = within(dialog).getByLabelText("Applied date");
    await userEvent.clear(appliedInput);
    await userEvent.type(appliedInput, "2026-12-06");

    await userEvent.type(within(dialog).getByLabelText("Salary min"), "80000");
    await userEvent.type(within(dialog).getByLabelText("Salary max"), "100000");
    await userEvent.type(within(dialog).getByLabelText("Currency"), "bdt");
    await userEvent.type(within(dialog).getByLabelText("Tags (comma separated)"), "go, postgres");

    const jdInput = within(dialog).getByLabelText("Job description snapshot");
    await userEvent.clear(jdInput);
    await userEvent.type(jdInput, "Updated JD text");

    await userEvent.click(within(dialog).getByLabelText("Status"));
    await userEvent.click(screen.getByRole("option", { name: "interviewing" }));

    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(createdCompanyName).toBe("NewCo Labs");
      expect(patchBody).toMatchObject({
        company_id: "33333333-3333-3333-3333-333333333333",
        title: "Senior Backend Engineer",
        applied_on: "2026-12-06",
        salary_min: 80000,
        salary_max: 100000,
        salary_currency: "BDT",
        job_description: "Updated JD text",
      });
      expect(statusBody).toMatchObject({ to: "interviewing" });
      expect(tagsBody).toEqual({ tags: ["go", "postgres"] });
      expect(screen.getByText("Application updated")).toBeInTheDocument();
    });
  });

  it("uploads a PDF on DocumentsPage via presigned URL and opens View PDF", async () => {
    let uploadedBytes = 0;
    let confirmBody: Record<string, unknown> | null = null;
    const docs: Array<Record<string, unknown>> = [];
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    server.use(
      http.get(`${BASE}/api/v1/documents`, () =>
        HttpResponse.json({ items: docs, storage_enabled: true }),
      ),
      http.post(`${BASE}/api/v1/documents/upload-url`, async ({ request }) => {
        const body = (await request.json()) as { size_bytes: number; label: string; file_name: string };
        uploadedBytes = body.size_bytes;
        return HttpResponse.json(
          {
            document_id: "44444444-4444-4444-4444-444444444444",
            upload_url: "https://storage.example.test/upload-target",
            expires_in: 300,
          },
          { status: 201 },
        );
      }),
      http.put("https://storage.example.test/upload-target", () =>
        new HttpResponse(null, { status: 200 }),
      ),
      http.post(`${BASE}/api/v1/documents/:id/confirm`, async ({ request }) => {
        confirmBody = (await request.json()) as Record<string, unknown>;
        const created = {
          id: "44444444-4444-4444-4444-444444444444",
          kind: "resume",
          label: "Resume_2026",
          url: "",
          has_file: true,
          file_name: "Resume_2026.pdf",
          mime_type: "application/pdf",
          size_bytes: uploadedBytes,
          version_note: "",
          is_default: Boolean(confirmBody.is_default),
          archived_at: null,
          created_at: "2026-12-06T10:00:00Z",
        };
        docs.splice(0, docs.length, created);
        return HttpResponse.json(created);
      }),
      http.get(`${BASE}/api/v1/documents/:id/download-url`, () =>
        HttpResponse.json({
          url: "https://storage.example.test/signed-pdf",
          expires_in: 300,
          file_name: "Resume_2026.pdf",
        }),
      ),
    );

    renderWithProviders(<DocumentsPage />);

    const fileInput = (await screen.findByLabelText("PDF file")) as HTMLInputElement;
    const pdfFile = new File(["%PDF-1.4 sample"], "Resume_2026.pdf", {
      type: "application/pdf",
    });
    await userEvent.upload(fileInput, pdfFile);

    expect(screen.getByPlaceholderText("Label (e.g. CV-Backend-v3) *")).toHaveValue("Resume_2026");

    await userEvent.click(screen.getByRole("button", { name: "Upload PDF" }));

    await screen.findByText("PDF uploaded");
    const viewBtn = await screen.findByRole("button", { name: "View PDF" });
    await userEvent.click(viewBtn);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        "https://storage.example.test/signed-pdf",
        "_blank",
        "noopener,noreferrer",
      );
    });
    openSpy.mockRestore();
  });
});
