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
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import { Separator } from "../../components/ui/separator.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table.js";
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
        message: `Undid batch (${res.deleted_applications} removed)`,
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
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Import &amp; Export</h1>
          <p className="text-xs text-zinc-400">
            Import your existing spreadsheet or export a complete JSON/CSV backup.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void handleDownload("json")}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
          <Button variant="outline" onClick={() => void handleDownload("csv")}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* CSV Upload */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="jt-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-2 text-xs">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose CSV file</span>
              <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
            </label>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2 text-zinc-400">
                <span>Date format:</span>
                <Select
                  value={dateFormat}
                  onValueChange={(v) => {
                    const fmt = v as DateFormatPref;
                    setDateFormat(fmt);
                    if (csvText) void runPreview(csvText, fmt);
                  }}
                >
                  <SelectTrigger className="h-8 w-[135px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto</SelectItem>
                    <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                    <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                    <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-zinc-400">
                <Checkbox
                  checked={skipDuplicates}
                  onCheckedChange={(checked) => setSkipDuplicates(Boolean(checked))}
                />
                Skip duplicates
              </label>
            </div>
          </div>

          {preview && (
            <div className="space-y-4 pt-2">
              <Separator />

              {preview.warnings.length > 0 && (
                <Alert variant="warning" className="flex-col items-start">
                  {preview.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </Alert>
              )}

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Column mapping ({preview.total_rows} rows)
                </h2>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {preview.detected_columns.map((col) => (
                    <div
                      key={col}
                      className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-black px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium">{col}</span>
                      <Select
                        value={mapping[col] ?? "__ignore__"}
                        onValueChange={(v) =>
                          setMapping((prev) => ({
                            ...prev,
                            [col]: (v === "__ignore__" ? null : v) as CsvFieldKey | null,
                          }))
                        }
                      >
                        <SelectTrigger aria-label={`Map column ${col}`} className="h-7 w-[140px]">
                          <SelectValue placeholder="Ignore" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__ignore__">Ignore</SelectItem>
                          {CsvFieldKeySchema.options.map((f) => (
                            <SelectItem key={f} value={f}>
                              {f}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>

              {preview.unmapped_statuses.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Map unknown statuses
                  </h2>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {preview.unmapped_statuses.map((st) => (
                      <div
                        key={st}
                        className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-black px-2.5 py-1.5 text-xs"
                      >
                        <span>{st}</span>
                        <Select
                          value={statusMap[st] ?? "applied"}
                          onValueChange={(v) =>
                            setStatusMap((prev) => ({
                              ...prev,
                              [st]: v as ApplicationStatus,
                            }))
                          }
                        >
                          <SelectTrigger className="h-7 w-[140px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ApplicationStatusSchema.options.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-hidden rounded-md border border-zinc-800">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-2.5">#</TableHead>
                      <TableHead className="px-2.5">Company</TableHead>
                      <TableHead className="px-2.5">Title</TableHead>
                      <TableHead className="px-2.5">Status</TableHead>
                      <TableHead className="px-2.5">Applied</TableHead>
                      <TableHead className="px-2.5">Warnings</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.sample_rows.map((r) => (
                      <TableRow key={r.row_number}>
                        <TableCell className="px-2.5 py-1.5 tabular-nums text-zinc-400">
                          {r.row_number}
                        </TableCell>
                        <TableCell className="px-2.5 py-1.5">{r.mapped.company || "—"}</TableCell>
                        <TableCell className="px-2.5 py-1.5">{r.mapped.title || "—"}</TableCell>
                        <TableCell className="px-2.5 py-1.5">
                          {r.mapped.mapped_status ?? "?"}
                        </TableCell>
                        <TableCell className="px-2.5 py-1.5 tabular-nums">
                          {r.mapped.applied_on ?? "—"}
                        </TableCell>
                        <TableCell className="px-2.5 py-1.5 text-amber-300">
                          {r.warnings.join("; ")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex justify-end">
                <Button disabled={committing} onClick={() => void handleCommit()}>
                  {committing ? "Importing…" : `Commit ${preview.total_rows} row(s)`}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent batches with Undo */}
      <Card>
        <CardHeader>
          <CardTitle>Recent import batches</CardTitle>
        </CardHeader>
        <CardContent>
          {(batchesQuery.data?.items ?? []).length === 0 ? (
            <p className="text-xs text-zinc-400">No imports yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-800/80 text-sm">
              {(batchesQuery.data?.items ?? []).map((b) => (
                <li key={b.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-medium">{b.filename}</div>
                    <div className="text-xs text-zinc-400 tabular-nums">
                      {b.row_count} imported · {formatShortDate(b.created_at)}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleUndo(b.id)}
                    className="text-red-300 hover:bg-red-950/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Undo import
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
