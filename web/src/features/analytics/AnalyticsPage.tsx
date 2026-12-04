import type { AnalyticsSummary, Interview } from "@jobtrail/contracts";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Activity,
  Award,
  CalendarCheck,
  Clock3,
  Flame,
  Info,
  Layers,
  Send,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../../api/client.js";
import { useApplications } from "../../api/hooks.js";
import { Badge } from "../../components/ui/badge.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table.js";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs.js";
import { todayIsoLocal } from "../../lib/dates.js";
import {
  buildFunnelWithRates,
  buildInterviewBreakdown,
  buildPriorityBreakdown,
  buildStatusDistribution,
  buildTopTagsBreakdown,
  buildWeekdayCadence,
  buildWorkModeBreakdown,
  filterAppsByRange,
} from "./analyticsUtils.js";

type RangePreset = "30d" | "90d" | "6m" | "all";

const TOOLTIP_STYLE = {
  backgroundColor: "#09090b",
  border: "1px solid #27272a",
  borderRadius: "6px",
  color: "#FAFAFA",
  fontSize: "12px",
};

function computeRange(preset: RangePreset): { from?: string; to?: string; qs: string } {
  if (preset === "all") return { from: "2020-01-01", qs: "?from=2020-01-01" };
  const today = todayIsoLocal();
  const days = preset === "30d" ? 30 : preset === "90d" ? 90 : 180;
  const dt = new Date(`${today}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - days);
  const from = dt.toISOString().slice(0, 10);
  return { from, to: today, qs: `?from=${from}&to=${today}` };
}

function formatPct(rate: number | null): string {
  if (rate === null) return "—";
  return `${Math.round(rate * 100)}%`;
}

export function AnalyticsPage() {
  const [preset, setPreset] = useState<RangePreset>("90d");
  const { from, to, qs } = computeRange(preset);

  const summaryQuery = useQuery({
    queryKey: ["analytics", "summary", preset],
    queryFn: () => apiFetch<AnalyticsSummary>(`/api/v1/analytics/summary${qs}`),
  });
  const funnelQuery = useQuery({
    queryKey: ["analytics", "funnel", preset],
    queryFn: () =>
      apiFetch<{ items: Array<{ stage: string; reached: number }> }>(
        `/api/v1/analytics/funnel${qs}`,
      ),
  });
  const timeseriesQuery = useQuery({
    queryKey: ["analytics", "timeseries", preset],
    queryFn: () =>
      apiFetch<{ items: Array<{ bucket: string; applied: number; responses: number }> }>(
        `/api/v1/analytics/timeseries${qs}&bucket=week`,
      ),
  });
  const sourcesQuery = useQuery({
    queryKey: ["analytics", "sources", preset],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          source: string;
          applied: number;
          responses: number;
          interviews: number;
          response_rate: number | null;
          interview_rate: number | null;
        }>;
      }>(`/api/v1/analytics/sources${qs}`),
  });
  const resumesQuery = useQuery({
    queryKey: ["analytics", "resumes", preset],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          resume_document_id: string | null;
          label: string;
          applied: number;
          responses: number;
          interviews: number;
          response_rate: number | null;
          interview_rate: number | null;
        }>;
      }>(`/api/v1/analytics/resumes${qs}`),
  });

  const appsQuery = useApplications({ archived: "exclude", limit: 200 });
  const interviewsQuery = useQuery({
    queryKey: ["interviews"],
    queryFn: () => apiFetch<{ items: Interview[] }>("/api/v1/interviews"),
  });

  const allApps = appsQuery.data?.items ?? [];
  const rangedApps = useMemo(
    () => (preset === "all" ? allApps : filterAppsByRange(allApps, from, to)),
    [allApps, preset, from, to],
  );
  const interviews = interviewsQuery.data?.items ?? [];

  const funnelSteps = useMemo(
    () => buildFunnelWithRates(funnelQuery.data?.items ?? []),
    [funnelQuery.data?.items],
  );
  const statusDist = useMemo(() => buildStatusDistribution(rangedApps), [rangedApps]);
  const workModeData = useMemo(() => buildWorkModeBreakdown(rangedApps), [rangedApps]);
  const priorityData = useMemo(() => buildPriorityBreakdown(rangedApps), [rangedApps]);
  const interviewData = useMemo(() => buildInterviewBreakdown(interviews), [interviews]);
  const weekdayData = useMemo(() => buildWeekdayCadence(rangedApps), [rangedApps]);
  const topTagsData = useMemo(() => buildTopTagsBreakdown(rangedApps, 8), [rangedApps]);

  const s = summaryQuery.data;
  const sourceChartRows = (sourcesQuery.data?.items ?? []).map((row) => ({
    source: row.source.replace(/_/g, " "),
    applied: row.applied,
    responses: row.responses,
    interviews: row.interviews,
  }));

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Analytics</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <Info className="h-3.5 w-3.5 text-zinc-300" />
            Historical ratios from recorded status events, applications, and interview logs.
          </p>
        </div>

        <Tabs value={preset} onValueChange={(v) => setPreset(v as RangePreset)}>
          <TabsList>
            <TabsTrigger value="30d">30 days</TabsTrigger>
            <TabsTrigger value="90d">90 days</TabsTrigger>
            <TabsTrigger value="6m">6 months</TabsTrigger>
            <TabsTrigger value="all">All time</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Summary KPI Cards */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7"
      >
        <MetricCard
          label="Applied"
          value={s ? String(s.applied) : "—"}
          sublabel={s ? `${s.responses} responses` : undefined}
          icon={<Send className="h-4 w-4 text-sky-400" />}
        />
        <MetricCard
          label="Active"
          value={s ? String(s.active) : "—"}
          sublabel="In progress"
          icon={<Layers className="h-4 w-4 text-indigo-400" />}
        />
        <MetricCard
          label="Response rate"
          value={s ? formatPct(s.response_rate) : "—"}
          sublabel="First reply share"
          icon={<Activity className="h-4 w-4 text-cyan-400" />}
        />
        <MetricCard
          label="Interview rate"
          value={s ? formatPct(s.interview_rate) : "—"}
          sublabel={s ? `${s.interviews} reached` : undefined}
          icon={<Flame className="h-4 w-4 text-amber-400" />}
        />
        <MetricCard
          label="Offer rate"
          value={s ? formatPct(s.offer_rate) : "—"}
          sublabel={s ? `${s.offers} offers` : undefined}
          icon={<Award className="h-4 w-4 text-emerald-400" />}
        />
        <MetricCard
          label="Median response"
          value={
            s && s.median_days_to_first_response !== null
              ? `${s.median_days_to_first_response}d`
              : "—"
          }
          sublabel="Days to reply"
          icon={<Clock3 className="h-4 w-4 text-zinc-200" />}
        />
        <MetricCard
          label="Interviews logged"
          value={String(interviews.length)}
          sublabel="All rounds"
          icon={<CalendarCheck className="h-4 w-4 text-zinc-100" />}
        />
      </motion.div>

      {/* Row 1: Stage Funnel + Weekly Trend Area Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stage funnel (ever reached)</CardTitle>
            <CardDescription>Applications reaching each stage and step conversion</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnelSteps} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis type="number" stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="stage" stroke="#A1A1AA" fontSize={12} width={90} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Bar dataKey="reached" name="Reached" fill="#FAFAFA" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {funnelSteps.map((step) => (
                <Badge key={step.stage} variant="secondary" className="font-mono text-[11px]">
                  <span className="capitalize">{step.stage}:</span>
                  <span className="text-zinc-100">{step.reached}</span>
                  {step.conversionPct !== null && (
                    <span className="text-zinc-500">({step.conversionPct}%)</span>
                  )}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Weekly application &amp; response cadence</CardTitle>
            <CardDescription>Applications submitted vs first responses per ISO week</CardDescription>
          </CardHeader>
          <CardContent className="h-72 w-full">
            {(timeseriesQuery.data?.items ?? []).length === 0 ? (
              <EmptyChartState label="No weekly application events in this range." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeseriesQuery.data?.items ?? []}>
                  <defs>
                    <linearGradient id="appliedFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#71717A" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#71717A" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="respFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FAFAFA" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#FAFAFA" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis dataKey="bucket" stroke="#71717A" fontSize={11} />
                  <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "12px", color: "#A1A1AA" }} />
                  <Area
                    type="monotone"
                    dataKey="applied"
                    name="Applied"
                    stroke="#A1A1AA"
                    strokeWidth={1.75}
                    fill="url(#appliedFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="responses"
                    name="Responses"
                    stroke="#FAFAFA"
                    strokeWidth={2}
                    fill="url(#respFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Pipeline Status Donut + Interview Rounds Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current pipeline status mix</CardTitle>
            <CardDescription>Live snapshot of non-archived applications in range</CardDescription>
          </CardHeader>
          <CardContent>
            {statusDist.length === 0 ? (
              <EmptyChartState label="No applications recorded in this range." />
            ) : (
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusDist}
                        dataKey="count"
                        nameKey="label"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={2}
                        stroke="#09090B"
                        strokeWidth={2}
                      >
                        {statusDist.map((entry) => (
                          <Cell key={entry.status} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {statusDist.map((row) => (
                    <div key={row.status} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="text-zinc-200">{row.label}</span>
                      </div>
                      <span className="font-mono tabular-nums text-zinc-400">{row.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Interview rounds &amp; outcomes</CardTitle>
            <CardDescription>Logged interview stages grouped by outcome</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            {interviewData.length === 0 ? (
              <EmptyChartState label="No interviews scheduled or completed yet." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={interviewData}>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis dataKey="kind" stroke="#71717A" fontSize={11} />
                  <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "12px", color: "#A1A1AA" }} />
                  <Bar dataKey="passed" name="Passed" stackId="iv" fill="#34D399" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pending" name="Pending" stackId="iv" fill="#FAFAFA" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" stackId="iv" fill="#F87171" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Source Comparison Chart + Work Mode & Priority Mix */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Channel performance comparison</CardTitle>
            <CardDescription>Applied volume vs replies and interviews per source</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            {sourceChartRows.length === 0 ? (
              <EmptyChartState label="No source data in selected range." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sourceChartRows}>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis dataKey="source" stroke="#71717A" fontSize={11} />
                  <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "12px", color: "#A1A1AA" }} />
                  <Bar dataKey="applied" name="Applied" fill="#52525B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="responses" name="Responses" fill="#A1A1AA" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="interviews" name="Interviews" fill="#FAFAFA" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Work mode &amp; priority</CardTitle>
            <CardDescription>Focus across remote/hybrid/onsite and urgency</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {rangedApps.length === 0 ? (
              <EmptyChartState label="No applications in range." />
            ) : (
              <>
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Work mode
                  </div>
                  <div className="space-y-1.5">
                    {workModeData.map((wm) => {
                      const pct = Math.round((wm.count / rangedApps.length) * 100);
                      return (
                        <div key={wm.mode} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-zinc-200">{wm.mode}</span>
                            <span className="font-mono text-zinc-400">
                              {wm.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: wm.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 border-t border-zinc-800 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Priority tiers
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {priorityData.map((p) => (
                      <div key={p.priority} className="flex items-center justify-between">
                        <span className="text-zinc-300">{p.priority}</span>
                        <span className="font-mono text-zinc-400">
                          {p.count} apps · {p.interviewingOrLater} interviewing+
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 4: Weekday Cadence + Top Tags */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Day-of-week application cadence</CardTitle>
            <CardDescription>When you submit or log the most applications</CardDescription>
          </CardHeader>
          <CardContent className="h-60 w-full">
            {rangedApps.length === 0 ? (
              <EmptyChartState label="No activity dates in selected range." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekdayData}>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis dataKey="day" stroke="#71717A" fontSize={11} />
                  <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="applied" name="Applications" fill="#FAFAFA" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top skills &amp; tags targeted</CardTitle>
            <CardDescription>Most frequent tags vs applications reaching interviews</CardDescription>
          </CardHeader>
          <CardContent className="h-60 w-full">
            {topTagsData.length === 0 ? (
              <EmptyChartState label="Add tags to applications to compare skill traction." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topTagsData} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                  <XAxis type="number" stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="tag" stroke="#A1A1AA" fontSize={11} width={96} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "12px", color: "#A1A1AA" }} />
                  <Bar dataKey="count" name="Applications" fill="#52525B" radius={[0, 4, 4, 0]} />
                  <Bar
                    dataKey="interviews"
                    name="Interviewing+"
                    fill="#FAFAFA"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 5: Detailed Effectiveness Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <EffectivenessTable
          title="Source effectiveness"
          labelHeader="Source"
          rows={(sourcesQuery.data?.items ?? []).map((r) => ({
            key: r.source,
            label: r.source,
            applied: r.applied,
            responses: r.responses,
            interviews: r.interviews,
            responseRate: r.response_rate,
            interviewRate: r.interview_rate,
          }))}
        />
        <EffectivenessTable
          title="Resume version effectiveness"
          labelHeader="Resume"
          rows={(resumesQuery.data?.items ?? []).map((r) => ({
            key: r.resume_document_id ?? "none",
            label: r.label,
            applied: r.applied,
            responses: r.responses,
            interviews: r.interviews,
            responseRate: r.response_rate,
            interviewRate: r.interview_rate,
          }))}
        />
      </div>
    </div>
  );
}

function EmptyChartState({ label }: { label: string }) {
  return (
    <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-zinc-800 bg-black p-4 text-center text-xs text-zinc-500">
      {label}
    </div>
  );
}

function MetricCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: ReactNode;
}) {
  return (
    <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.14 }}>
      <Card className="h-full">
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">{label}</span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-black">
              {icon}
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
            {value}
          </div>
          {sublabel && <div className="mt-0.5 text-[11px] text-zinc-500">{sublabel}</div>}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function EffectivenessTable({
  title,
  labelHeader,
  rows,
}: {
  title: string;
  labelHeader: string;
  rows: Array<{
    key: string;
    label: string;
    applied: number;
    responses: number;
    interviews: number;
    responseRate: number | null;
    interviewRate: number | null;
  }>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Rows with fewer than 5 applications are dimmed.</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-xs text-zinc-400">No applied applications in this range.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-2">{labelHeader}</TableHead>
                <TableHead className="px-2">Applied</TableHead>
                <TableHead className="px-2">Resp.</TableHead>
                <TableHead className="px-2">Resp. %</TableHead>
                <TableHead className="px-2">Int. %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.key}
                  className={row.applied < 5 ? "text-zinc-500" : "text-zinc-100"}
                >
                  <TableCell className="px-2 font-medium">{row.label}</TableCell>
                  <TableCell className="px-2 font-mono">{row.applied}</TableCell>
                  <TableCell className="px-2 font-mono">{row.responses}</TableCell>
                  <TableCell className="px-2 font-mono">{formatPct(row.responseRate)}</TableCell>
                  <TableCell className="px-2 font-mono">{formatPct(row.interviewRate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
