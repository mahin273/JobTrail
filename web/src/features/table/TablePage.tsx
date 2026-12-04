import { ApplicationStatusSchema, type ApplicationStatus } from "@jobtrail/contracts";
import { Archive, ExternalLink, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApplications, useBulkApplications, useTags } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { formatShortDate } from "../../lib/dates.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function TablePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ApplicationStatus>("rejected");

  const { pushToast } = useToast();
  const bulkMut = useBulkApplications();
  const tagsQuery = useTags();

  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "";
  const source = searchParams.get("source") ?? "";
  const priority = searchParams.get("priority") ?? "";
  const tag = searchParams.get("tag") ?? "";
  const archived = searchParams.get("archived") ?? "exclude";
  const stale = searchParams.get("stale") ?? "";
  const sort = searchParams.get("sort") ?? "-updated_at";
  const page = Math.max(0, Number(searchParams.get("page") ?? "0") || 0);
  const limit = 50;

  const appsQuery = useApplications({
    q: q || undefined,
    status: status ? [status] : undefined,
    source: source || undefined,
    priority: priority || undefined,
    tag: tag || undefined,
    archived,
    stale: stale || undefined,
    sort,
    limit,
    offset: page * limit,
  });

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== "page") next.delete("page");
    setSearchParams(next);
  };

  const clearFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const items = appsQuery.data?.items ?? [];
  const total = appsQuery.data?.total ?? 0;

  const activeChips = [
    q ? { key: "q", label: `Search: ${q}` } : null,
    status ? { key: "status", label: `Status: ${status}` } : null,
    source ? { key: "source", label: `Source: ${source}` } : null,
    priority ? { key: "priority", label: `Priority: P${priority}` } : null,
    tag ? { key: "tag", label: `Tag: ${tag}` } : null,
    stale === "true" ? { key: "stale", label: "Stale only" } : null,
    archived !== "exclude" ? { key: "archived", label: `Archived: ${archived}` } : null,
  ].filter((x): x is { key: string; label: string } => x !== null);

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? items.map((i) => i.id) : []);
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const runBulkArchive = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await bulkMut.mutateAsync({ ids: selectedIds, action: "archive" });
      pushToast({ variant: "success", message: `Archived ${res.updated} application(s)` });
      setSelectedIds([]);
    } catch {
      pushToast({ variant: "error", message: "Bulk archive failed" });
    }
  };

  const runBulkStatus = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await bulkMut.mutateAsync({
        ids: selectedIds,
        action: "status",
        payload: { status: bulkStatus },
      });
      pushToast({ variant: "success", message: `Updated ${res.updated} application(s)` });
      setSelectedIds([]);
    } catch {
      pushToast({ variant: "error", message: "Bulk status change failed" });
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Applications</h1>
          <p className="text-xs text-[#71717A] tabular-nums">{total} tracked record(s)</p>
        </div>
        <button
          type="button"
          onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
          className="jt-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#D4D4D8]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#A1A1AA]" />
          Density: {density}
        </button>
      </div>

      {/* FilterBar (URL-synced) */}
      <div className="jt-panel flex flex-wrap items-center gap-2 rounded-2xl p-3">
        <input
          type="search"
          aria-label="Filter by keyword"
          value={q}
          onChange={(e) => setFilter("q", e.target.value)}
          placeholder="Search company, role, JD…"
          className="jt-input w-full sm:w-56 rounded-lg px-3 py-1.5 text-xs placeholder:text-[#71717A]"
        />

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setFilter("status", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="">All statuses</option>
          {ApplicationStatusSchema.options.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by source"
          value={source}
          onChange={(e) => setFilter("source", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="">All sources</option>
          <option value="linkedin">LinkedIn</option>
          <option value="company_site">Company site</option>
          <option value="referral">Referral</option>
          <option value="indeed">Indeed</option>
          <option value="bdjobs">BDJobs</option>
          <option value="other">Other</option>
        </select>

        <select
          aria-label="Filter by priority"
          value={priority}
          onChange={(e) => setFilter("priority", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="">All priorities</option>
          <option value="1">P1</option>
          <option value="2">P2</option>
          <option value="3">P3</option>
        </select>

        <select
          aria-label="Filter by tag"
          value={tag}
          onChange={(e) => setFilter("tag", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="">All tags</option>
          {(tagsQuery.data?.items ?? []).map((t) => (
            <option key={t.id} value={t.name}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter archived"
          value={archived}
          onChange={(e) => setFilter("archived", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="exclude">Active only</option>
          <option value="only">Archived only</option>
          <option value="include">Include archived</option>
        </select>

        <select
          aria-label="Sort by"
          value={sort}
          onChange={(e) => setFilter("sort", e.target.value)}
          className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
        >
          <option value="-updated_at">Recently updated</option>
          <option value="-applied_on">Newest applied</option>
          <option value="applied_on">Oldest applied</option>
          <option value="company">Company A–Z</option>
          <option value="priority">Priority P1–P3</option>
          <option value="deadline_on">Deadline soonest</option>
        </select>
      </div>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key, "")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-xs text-[#FAFAFA] hover:border-white/[0.2]"
            >
              <span>{c.label}</span>
              <X className="h-3 w-3 text-[#A1A1AA]" />
            </button>
          ))}
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-[#B7F34A] hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#B7F34A]/35 bg-[#B7F34A]/[0.07] px-4 py-2.5 text-xs backdrop-blur-md">
          <span className="font-semibold text-[#B7F34A]">{selectedIds.length} selected</span>
          <button
            type="button"
            onClick={() => void runBulkArchive()}
            className="jt-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
          >
            <Archive className="h-3.5 w-3.5" />
            Archive
          </button>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Bulk status target"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as ApplicationStatus)}
              className="jt-input rounded-lg px-2 py-1 text-xs"
            >
              {ApplicationStatusSchema.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void runBulkStatus()}
              className="jt-btn-primary rounded-lg px-3 py-1 text-xs"
            >
              Set status
            </button>
          </div>
        </div>
      )}

      {appsQuery.isLoading ? (
        <div className="jt-panel h-64 animate-pulse rounded-2xl" />
      ) : appsQuery.isError ? (
        <div className="jt-panel rounded-2xl border-red-500/30 p-4 text-sm text-red-200 flex items-center justify-between">
          <span>Failed to load applications.</span>
          <button
            type="button"
            onClick={() => void appsQuery.refetch()}
            className="rounded-lg border border-red-500/40 px-3 py-1 text-xs"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="jt-panel rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
          {activeChips.length > 0 ? (
            <>
              No applications match these filters.{" "}
              <button type="button" onClick={clearFilters} className="text-[#B7F34A] underline">
                Clear filters
              </button>
            </>
          ) : (
            <>
              No applications yet — press{" "}
              <kbd className="jt-kbd font-mono">n</kbd> to add one.
            </>
          )}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="jt-panel hidden md:block overflow-x-auto rounded-2xl">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#71717A]">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={selectedIds.length > 0 && selectedIds.length === items.length}
                      onChange={(e) => toggleAll(e.target.checked)}
                    />
                  </th>
                  <th className="px-3 py-3">Company</th>
                  <th className="px-3 py-3">Role</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Priority</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3">Applied</th>
                  <th className="px-4 py-3 text-right">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {items.map((app) => {
                  const pad = density === "compact" ? "py-2" : "py-3";
                  return (
                    <tr
                      key={app.id}
                      className="transition-colors hover:bg-white/[0.03]"
                    >
                      <td className={`px-4 ${pad}`}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${app.company_name_snapshot} ${app.title}`}
                          checked={selectedIds.includes(app.id)}
                          onChange={() => toggleOne(app.id)}
                        />
                      </td>
                      <td className={`px-3 ${pad} font-medium`}>
                        <Link
                          to={`/applications/${app.id}`}
                          className="inline-flex items-center gap-2.5 text-[#FAFAFA] hover:text-[#B7F34A]"
                        >
                          <CompanyAvatar name={app.company_name_snapshot} size="sm" />
                          <span>{app.company_name_snapshot}</span>
                        </Link>
                      </td>
                      <td className={`px-3 ${pad} text-[#D4D4D8]`}>
                        <Link to={`/applications/${app.id}`} className="hover:underline">
                          {app.title}
                        </Link>
                      </td>
                      <td className={`px-3 ${pad}`}>
                        <StatusBadge status={app.status} compact />
                      </td>
                      <td className={`px-3 ${pad}`}>
                        <PriorityDot priority={app.priority} />
                      </td>
                      <td className={`px-3 ${pad} text-xs text-[#A1A1AA]`}>
                        {app.source.replace(/_/g, " ")}
                      </td>
                      <td className={`px-3 ${pad} font-mono text-xs text-[#A1A1AA] tabular-nums`}>
                        {formatShortDate(app.applied_on)}
                      </td>
                      <td className={`px-4 ${pad} text-right`}>
                        {app.job_url && isSafeHttpUrl(app.job_url) ? (
                          <a
                            href={app.job_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open job posting for ${app.title}`}
                            className="inline-flex rounded-md p-1 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#B7F34A]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="text-xs text-[#52525B]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked rows */}
          <div className="space-y-2.5 md:hidden">
            {items.map((app) => (
              <Link
                key={app.id}
                to={`/applications/${app.id}`}
                className="jt-card block rounded-2xl p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CompanyAvatar name={app.company_name_snapshot} size="md" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#FAFAFA]">
                        {app.company_name_snapshot}
                      </div>
                      <div className="truncate text-xs text-[#A1A1AA]">{app.title}</div>
                    </div>
                  </div>
                  <StatusBadge status={app.status} compact />
                </div>
                <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-xs text-[#A1A1AA] tabular-nums">
                  <PriorityDot priority={app.priority} />
                  <span>Applied {formatShortDate(app.applied_on)}</span>
                </div>
              </Link>
            ))}
          </div>

          {/* Pagination */}
          {total > limit && (
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span className="tabular-nums">
                Showing {page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setFilter("page", String(page - 1))}
                  className="jt-btn-secondary rounded-lg px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={(page + 1) * limit >= total}
                  onClick={() => setFilter("page", String(page + 1))}
                  className="jt-btn-secondary rounded-lg px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
