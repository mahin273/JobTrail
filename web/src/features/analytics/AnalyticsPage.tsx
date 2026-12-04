import type { AnalyticsSummary } from "@jobtrail/contracts";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Activity, Clock3, Flame, Info, Layers, Send } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../../api/client.js";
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

type RangePreset = "30d" | "90d" | "6m" | "all";

function computeRangeQuery(preset: RangePreset): string {
  if (preset === "all") return "?from=2020-01-01";
  const today = todayIsoLocal();
  const days = preset === "30d" ? 30 : preset === "90d" ? 90 : 180;
  const dt = new Date(`${today}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - days);
  const from = dt.toISOString().slice(0, 10);
  return `?from=${from}&to=${today}`;
}

function formatPct(rate: number | null): string {
  if (rate === null) return "—";
  return `${Math.round(rate * 100)}%`;
}

export function AnalyticsPage() {
  const [preset, setPreset] = useState<RangePreset>("90d");
  const qs = computeRangeQuery(preset);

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

  const s = summaryQuery.data;

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Analytics</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <Info className="h-3.5 w-3.5 text-[#B7F34A]" />
            Historical ratios from recorded status events, not hiring probabilities.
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

      {/* Summary Cards */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-5"
      >
        <MetricCard
          label="Applied"
          value={s ? String(s.applied) : "—"}
          icon={<Send className="h-4 w-4 text-sky-400" />}
        />
        <MetricCard
          label="Active"
          value={s ? String(s.active) : "—"}
          icon={<Layers className="h-4 w-4 text-indigo-400" />}
        />
        <MetricCard
          label="Response rate"
          value={s ? formatPct(s.response_rate) : "—"}
          icon={<Activity className="h-4 w-4 text-cyan-400" />}
        />
        <MetricCard
          label="Interview rate"
          value={s ? formatPct(s.interview_rate) : "—"}
          icon={<Flame className="h-4 w-4 text-[#B7F34A]" />}
        />
        <MetricCard
          label="Median response"
          value={
            s && s.median_days_to_first_response !== null
              ? `${s.median_days_to_first_response}d`
              : "—"
          }
          icon={<Clock3 className="h-4 w-4 text-amber-400" />}
        />
      </motion.div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stage funnel (ever reached)</CardTitle>
            <CardDescription>Applications that reached or passed each stage</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelQuery.data?.items ?? []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                <XAxis type="number" stroke="#71717A" fontSize={11} allowDecimals={false} />
                <YAxis type="category" dataKey="stage" stroke="#A1A1AA" fontSize={12} width={92} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    backgroundColor: "#09090b",
                    border: "1px solid #27272a",
                    borderRadius: "6px",
                    color: "#FAFAFA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="reached" fill="#B7F34A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Applications &amp; responses per week</CardTitle>
            <CardDescription>Weekly cadence vs first responses received</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeseriesQuery.data?.items ?? []}>
                <CartesianGrid stroke="#1f1f23" strokeDasharray="3 3" />
                <XAxis dataKey="bucket" stroke="#71717A" fontSize={11} />
                <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    backgroundColor: "#09090b",
                    border: "1px solid #27272a",
                    borderRadius: "6px",
                    color: "#FAFAFA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="applied" name="Applied" fill="#60A5FA" radius={[4, 4, 0, 0]} />
                <Bar dataKey="responses" name="Responses" fill="#B7F34A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Effectiveness tables */}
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

function MetricCard({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.14 }}>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">{label}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-black">
              {icon}
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
            {value}
          </div>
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
                <TableHead className="px-2">Response %</TableHead>
                <TableHead className="px-2">Interview %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key} className={r.applied < 5 ? "opacity-55" : ""}>
                  <TableCell className="px-2 py-2 text-xs font-medium text-[#FAFAFA]">
                    {r.label}
                  </TableCell>
                  <TableCell className="px-2 py-2 font-mono text-xs tabular-nums text-zinc-300">
                    {r.applied}
                  </TableCell>
                  <TableCell className="px-2 py-2 font-mono text-xs tabular-nums text-zinc-300">
                    {formatPct(r.responseRate)}
                  </TableCell>
                  <TableCell className="px-2 py-2 font-mono text-xs tabular-nums text-[#B7F34A]">
                    {formatPct(r.interviewRate)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
