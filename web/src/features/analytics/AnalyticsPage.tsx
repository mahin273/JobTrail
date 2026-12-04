import type { AnalyticsSummary } from "@jobtrail/contracts";
import { useQuery } from "@tanstack/react-query";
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
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Analytics</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#A1A1AA]">
            <Info className="h-3.5 w-3.5 text-[#B7F34A]" />
            Historical ratios from recorded status events, not hiring probabilities.
          </p>
        </div>

        <div className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 text-xs">
          {(
            [
              ["30d", "30 days"],
              ["90d", "90 days"],
              ["6m", "6 months"],
              ["all", "All time"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key)}
              className={`rounded-lg px-3 py-1 font-medium transition-all ${
                preset === key
                  ? "bg-[#B7F34A] text-[#09090B] shadow-sm"
                  : "text-[#A1A1AA] hover:text-[#FAFAFA]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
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
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="jt-panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold tracking-tight">Stage funnel (ever reached)</h2>
          <p className="text-[11px] text-[#71717A]">
            Applications that reached or passed each stage
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelQuery.data?.items ?? []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis type="number" stroke="#71717A" fontSize={11} allowDecimals={false} />
                <YAxis type="category" dataKey="stage" stroke="#A1A1AA" fontSize={12} width={92} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    backgroundColor: "#141418",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    color: "#FAFAFA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="reached" fill="#B7F34A" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="jt-panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold tracking-tight">
            Applications &amp; responses per week
          </h2>
          <p className="text-[11px] text-[#71717A]">Weekly cadence vs first responses received</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeseriesQuery.data?.items ?? []}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="bucket" stroke="#71717A" fontSize={11} />
                <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    backgroundColor: "#141418",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    color: "#FAFAFA",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="applied" name="Applied" fill="#60A5FA" radius={[5, 5, 0, 0]} />
                <Bar dataKey="responses" name="Responses" fill="#B7F34A" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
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
    <div className="jt-panel rounded-2xl p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#A1A1AA]">{label}</span>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.03]">
          {icon}
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
        {value}
      </div>
    </div>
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
    <div className="jt-panel rounded-2xl p-5">
      <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
      <p className="text-[11px] text-[#71717A]">Rows with fewer than 5 applications are dimmed.</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-xs text-[#A1A1AA]">No applied applications in this range.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#71717A]">
              <tr>
                <th className="py-2.5 pr-2">{labelHeader}</th>
                <th className="py-2.5 px-2">Applied</th>
                <th className="py-2.5 px-2">Response %</th>
                <th className="py-2.5 pl-2">Interview %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map((r) => (
                <tr key={r.key} className={r.applied < 5 ? "opacity-55" : ""}>
                  <td className="py-2.5 pr-2 font-medium text-[#FAFAFA]">{r.label}</td>
                  <td className="py-2.5 px-2 font-mono tabular-nums text-[#D4D4D8]">{r.applied}</td>
                  <td className="py-2.5 px-2 font-mono tabular-nums text-[#D4D4D8]">
                    {formatPct(r.responseRate)}
                  </td>
                  <td className="py-2.5 pl-2 font-mono tabular-nums text-[#B7F34A]">
                    {formatPct(r.interviewRate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
