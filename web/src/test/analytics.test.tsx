import type { ApplicationSummary, Interview } from "@jobtrail/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AnalyticsPage } from "../features/analytics/AnalyticsPage.js";
import {
  buildFunnelWithRates,
  buildInterviewBreakdown,
  buildPriorityBreakdown,
  buildStatusDistribution,
  buildTopTagsBreakdown,
  buildWeekdayCadence,
  buildWorkModeBreakdown,
} from "../features/analytics/analyticsUtils.js";

const sampleApps: ApplicationSummary[] = [
  {
    id: "a1",
    company: { id: "c1", name: "Acme" },
    company_name_snapshot: "Acme",
    title: "Backend Engineer",
    status: "interviewing",
    source: "linkedin",
    job_url: "",
    location: "Remote",
    work_mode: "remote",
    employment_type: "full_time",
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    priority: 1,
    applied_on: "2026-12-01",
    deadline_on: null,
    resume_document_id: null,
    cover_letter_document_id: null,
    outcome_reason: "",
    closed_at: null,
    last_activity_at: "2026-12-01T10:00:00Z",
    archived_at: null,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    tags: [
      { id: "t1", name: "typescript", color: "slate" },
      { id: "t2", name: "postgres", color: "slate" },
    ],
    next_reminder: null,
  },
  {
    id: "a2",
    company: { id: "c2", name: "Beta" },
    company_name_snapshot: "Beta",
    title: "SWE",
    status: "applied",
    source: "referral",
    job_url: "",
    location: "Dhaka",
    work_mode: "hybrid",
    employment_type: "full_time",
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    priority: 2,
    applied_on: "2026-12-02",
    deadline_on: null,
    resume_document_id: null,
    cover_letter_document_id: null,
    outcome_reason: "",
    closed_at: null,
    last_activity_at: "2026-12-02T10:00:00Z",
    archived_at: null,
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    tags: [{ id: "t1", name: "typescript", color: "slate" }],
    next_reminder: null,
  },
];

const sampleInterviews: Interview[] = [
  {
    id: "iv1",
    application_id: "a1",
    company_name: "Acme",
    application_title: "Backend Engineer",
    round_no: 1,
    kind: "technical",
    scheduled_at: "2026-12-06T10:00:00Z",
    timezone: "UTC",
    duration_min: 60,
    mode: "video",
    location_or_link: "",
    contact_id: null,
    status: "completed",
    outcome: "passed",
    prep_notes: "",
    feedback_notes: "",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
];

const BASE = "http://localhost:5173";

const server = setupServer(
  http.get(`${BASE}/api/v1/analytics/summary`, () =>
    HttpResponse.json({
      range: { from: "2026-09-01", to: "2026-12-05" },
      applied: 10,
      active: 4,
      responses: 5,
      interviews: 3,
      offers: 1,
      response_rate: 0.5,
      interview_rate: 0.3,
      offer_rate: 0.1,
      median_days_to_first_response: 4,
    }),
  ),
  http.get(`${BASE}/api/v1/analytics/funnel`, () =>
    HttpResponse.json({
      items: [
        { stage: "applied", reached: 10 },
        { stage: "screening", reached: 5 },
        { stage: "interviewing", reached: 3 },
      ],
    }),
  ),
  http.get(`${BASE}/api/v1/analytics/timeseries`, () =>
    HttpResponse.json({
      items: [{ bucket: "2026-12-01", applied: 6, responses: 3 }],
    }),
  ),
  http.get(`${BASE}/api/v1/analytics/sources`, () =>
    HttpResponse.json({
      items: [
        {
          source: "linkedin",
          applied: 6,
          responses: 3,
          interviews: 2,
          response_rate: 0.5,
          interview_rate: 0.33,
        },
      ],
    }),
  ),
  http.get(`${BASE}/api/v1/analytics/resumes`, () =>
    HttpResponse.json({
      items: [
        {
          resume_document_id: "r1",
          label: "Backend-CV-v2",
          applied: 8,
          responses: 4,
          interviews: 3,
          response_rate: 0.5,
          interview_rate: 0.38,
        },
      ],
    }),
  ),
  http.get(`${BASE}/api/v1/applications`, () =>
    HttpResponse.json({ items: sampleApps, total: sampleApps.length, limit: 200, offset: 0 }),
  ),
  http.get(`${BASE}/api/v1/interviews`, () =>
    HttpResponse.json({ items: sampleInterviews }),
  ),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("analyticsUtils", () => {
  it("computes funnel conversions, status/work-mode/priority/weekday/tag/interview breakdowns", () => {
    const funnel = buildFunnelWithRates([
      { stage: "applied", reached: 10 },
      { stage: "screening", reached: 4 },
      { stage: "offer", reached: 1 },
    ]);
    expect(funnel.map((f) => f.conversionPct)).toEqual([100, 40, 25]);

    const statusDist = buildStatusDistribution(sampleApps);
    expect(statusDist).toHaveLength(2);

    const workModes = buildWorkModeBreakdown(sampleApps);
    expect(workModes.map((w) => [w.mode, w.count])).toEqual([
      ["Remote", 1],
      ["Hybrid", 1],
    ]);

    const priorities = buildPriorityBreakdown(sampleApps);
    expect(priorities[0]).toEqual({ priority: "P1 · High", count: 1, interviewingOrLater: 1 });

    const ivs = buildInterviewBreakdown(sampleInterviews);
    expect(ivs[0]).toEqual({ kind: "technical", total: 1, passed: 1, pending: 0, failed: 0 });

    const weekdays = buildWeekdayCadence(sampleApps);
    expect(weekdays.reduce((sum, d) => sum + d.applied, 0)).toBe(2);

    const tags = buildTopTagsBreakdown(sampleApps);
    expect(tags[0]).toEqual({ tag: "#typescript", count: 2, interviews: 1 });
  });
});

describe("AnalyticsPage", () => {
  it("renders expanded KPIs and multi-chart sections from real API responses", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/analytics"]}>
          <AnalyticsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Offer rate")).toBeInTheDocument();
      expect(screen.getByText("10%")).toBeInTheDocument();
    });

    expect(screen.getByText("Interviews logged")).toBeInTheDocument();
    expect(screen.getByText("Current pipeline status mix")).toBeInTheDocument();
    expect(screen.getByText("Interview rounds & outcomes")).toBeInTheDocument();
    expect(screen.getByText("Channel performance comparison")).toBeInTheDocument();
    expect(screen.getByText("Day-of-week application cadence")).toBeInTheDocument();
    expect(screen.getByText("Top skills & tags targeted")).toBeInTheDocument();
    expect(screen.getByText("Backend-CV-v2")).toBeInTheDocument();
  });
});
