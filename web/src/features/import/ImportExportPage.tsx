import {
  ApplicationStatusSchema,
  CsvFieldKeySchema,
  type ApplicationStatus,
  type CsvFieldKey,
  type CsvPreviewResponse,
  type DateFormatPref,
} from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RotateCcw, Upload } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { apiFetch, getAccessToken } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { formatShortDate } from "../../lib/dates.js";

export function ImportExportPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [csvText, setCsvText] = useState("");
  const [filename, setFilename] = useState("import.csv");
  const [dateFormat, setDateFormat] = useState<DateFormatPref>("auto");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [preview, setPreview] = useState<CsvPreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, CsvFieldKey | null>>({});
  const [statusMap, setStatusMap] = useState<Record<string, ApplicationStatus>>({});
  const [committing, setCommitting] = useState(false);

  const batchesQuery = useQuery({
    queryKey: ["import-batches"],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; filename: string; row_count: number; created_at: string }>;
      }>("/api/v1/import/batches"),
  });

  const runPreview = async (text: string, fmt: DateFormatPref) => {
    try {
      const res = await apiFetch<CsvPreviewResponse>("/api/v1/import/csv/preview", {
        method: "POST",
        body: JSON.stringify({ csv_text: text, date_format: fmt }),
      });
      setPreview(res);
      setMapping(res.suggested_mapping);
      const nextStatusMap: Record<string, ApplicationStatus> = {};
      for (const s of res.unmapped_statuses) {
        nextStatusMap[s] = "applied";
      }
      setStatusMap((prev) => ({ ...nextStatusMap, ...prev }));
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to parse CSV",
      });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    const text = await file.text();
    setCsvText(text);
    await runPreview(text, dateFormat);
  };

  const handleCommit = async () => {
    if (!csvText) return;
    setCommitting(true);
    try {
      const res = await apiFetch<{ batch_id: string; created: number; skipped: number }>(
        "/api/v1/import/csv/commit",
        {
          method: "POST",
          body: JSON.stringify({
            csv_text: csvText,
            filename,
            mapping,
            status_map: statusMap,
            date_format: dateFormat,
            skip_duplicates: skipDuplicates,
          }),
        },
      );
      pushToast({
        variant: "success",
        message: `Imported ${res.created} applications (${res.skipped} skipped)`,
      });
      setPreview(null);
      setCsvText("");
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["import-batches"] });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "CSV commit failed",
      });
    } finally {
      setCommitting(false);
    }
  };

  const handleUndo = async (batchId: string) => {
    try {
      const res = await apiFetch<{ deleted_applications: number }>(
        `/api/v1/import/batches/${batchId}`,
        { method: "DELETE" },
      );
      pushToast({
        variant: "success",
        message: `Undid import (${res.deleted_applications} removed)`,
      });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["import-batches"] });
    } catch {
      pushToast({ variant: "error", message: "Undo failed" });
    }
  };

  const handleDownload = async (ext: "json" | "csv") => {
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/export.${ext}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jobtrail-export.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      pushToast({ variant: "error", message: "Export failed — please retry" });
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Import &amp; Export</h1>
          <p className="text-xs text-[#A1A1AA]">
            Import your existing spreadsheet or export a complete JSON/CSV backup.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleDownload("json")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1.5 text-xs font-medium hover:bg-[#18181B]"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => void handleDownload("csv")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1.5 text-xs font-medium hover:bg-[#18181B]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* CSV Upload */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#B7F34A] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:brightness-95">
            <Upload className="h-3.5 w-3.5" />
            <span>Choose CSV file</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
          </label>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-[#A1A1AA]">
              Date format:
              <select
                value={dateFormat}
                onChange={(e) => {
                  const fmt = e.target.value as DateFormatPref;
                  setDateFormat(fmt);
                  if (csvText) void runPreview(csvText, fmt);
                }}
                className="rounded border border-[#27272A] bg-[#09090B] px-2 py-1 text-[#FAFAFA]"
              >
                <option value="auto">Auto</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-[#A1A1AA]">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
              />
              Skip duplicates
            </label>
          </div>
        </div>

        {preview && (
          <div className="space-y-4 border-t border-[#27272A] pt-4">
            {preview.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                {preview.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Column mapping ({preview.total_rows} rows)
              </h2>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {preview.detected_columns.map((col) => (
                  <div
                    key={col}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium">{col}</span>
                    <select
                      aria-label={`Map column ${col}`}
                      value={mapping[col] ?? ""}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [col]: (e.target.value || null) as CsvFieldKey | null,
                        }))
                      }
                      className="rounded border border-[#27272A] bg-[#111114] px-1.5 py-0.5 text-xs"
                    >
                      <option value="">Ignore</option>
                      {CsvFieldKeySchema.options.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {preview.unmapped_statuses.length > 0 && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Map unknown statuses
                </h2>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {preview.unmapped_statuses.map((st) => (
                    <div
                      key={st}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs"
                    >
                      <span>{st}</span>
                      <select
                        value={statusMap[st] ?? "applied"}
                        onChange={(e) =>
                          setStatusMap((prev) => ({
                            ...prev,
                            [st]: e.target.value as ApplicationStatus,
                          }))
                        }
                        className="rounded border border-[#27272A] bg-[#111114] px-1.5 py-0.5 text-xs"
                      >
                        {ApplicationStatusSchema.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-[#27272A]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#27272A] bg-[#18181B] text-[#A1A1AA]">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">Company</th>
                    <th className="px-2.5 py-2">Title</th>
                    <th className="px-2.5 py-2">Status</th>
                    <th className="px-2.5 py-2">Applied</th>
                    <th className="px-2.5 py-2">Warnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A]">
                  {preview.sample_rows.map((r) => (
                    <tr key={r.row_number}>
                      <td className="px-2.5 py-1.5 tabular-nums text-[#A1A1AA]">{r.row_number}</td>
                      <td className="px-2.5 py-1.5">{r.mapped.company || "—"}</td>
                      <td className="px-2.5 py-1.5">{r.mapped.title || "—"}</td>
                      <td className="px-2.5 py-1.5">{r.mapped.mapped_status ?? "?"}</td>
                      <td className="px-2.5 py-1.5 tabular-nums">{r.mapped.applied_on ?? "—"}</td>
                      <td className="px-2.5 py-1.5 text-amber-300">{r.warnings.join("; ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={committing}
                onClick={() => void handleCommit()}
                className="rounded-lg bg-[#B7F34A] px-4 py-1.5 text-xs font-semibold text-[#09090B] disabled:opacity-50"
              >
                {committing ? "Importing…" : `Commit ${preview.total_rows} row(s)`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent batches with Undo */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3">
        <h2 className="text-sm font-semibold">Recent import batches</h2>
        {(batchesQuery.data?.items ?? []).length === 0 ? (
          <p className="text-xs text-[#A1A1AA]">No imports yet.</p>
        ) : (
          <ul className="divide-y divide-[#27272A] text-sm">
            {(batchesQuery.data?.items ?? []).map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2">
                <div>
                  <div className="font-medium">{b.filename}</div>
                  <div className="text-xs text-[#A1A1AA] tabular-nums">
                    {b.row_count} imported · {formatShortDate(b.created_at)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUndo(b.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1 text-xs text-red-300 hover:bg-red-950/30"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Undo import
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
