import { ApplicationStatusSchema, type ApplicationStatus } from "@jobtrail/contracts";
import { Archive, ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApplications, useBulkApplications, useTags } from "../../api/hooks.js";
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Applications</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
            className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1 text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            Density: {density}
          </button>
        </div>
      </div>

      {/* FilterBar (URL-synced) */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#27272A] bg-[#111114] p-3">
        <input
          type="search"
          aria-label="Filter by keyword"
          value={q}
          onChange={(e) => setFilter("q", e.target.value)}
          placeholder="Search company, role, JD…"
          className="w-full sm:w-52 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
        />

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setFilter("status", e.target.value)}
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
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
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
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
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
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
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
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
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
        >
          <option value="exclude">Active only</option>
          <option value="only">Archived only</option>
          <option value="include">Include archived</option>
        </select>

        <select
          aria-label="Sort by"
          value={sort}
          onChange={(e) => setFilter("sort", e.target.value)}
          className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#FAFAFA]"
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
              className="inline-flex items-center gap-1 rounded-full border border-[#27272A] bg-[#18181B] px-2.5 py-0.5 text-xs text-[#FAFAFA]"
            >
              <span>{c.label}</span>
              <X className="h-3 w-3 text-[#A1A1AA]" />
            </button>
          ))}
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs text-[#B7F34A] hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#B7F34A]/40 bg-[#18181B] px-3 py-2 text-xs">
          <span className="font-medium">{selectedIds.length} selected</span>
          <button
            type="button"
            onClick={() => void runBulkArchive()}
            className="inline-flex items-center gap-1 rounded border border-[#27272A] bg-[#111114] px-2 py-1 hover:bg-[#27272A]"
          >
            <Archive className="h-3.5 w-3.5" />
            Archive
          </button>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Bulk status target"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as ApplicationStatus)}
              className="rounded border border-[#27272A] bg-[#09090B] px-2 py-1 text-xs"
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
              className="rounded bg-[#B7F34A] px-2.5 py-1 font-semibold text-[#09090B]"
            >
              Set status
            </button>
          </div>
        </div>
      )}

      {appsQuery.isLoading ? (
        <div className="h-64 animate-pulse rounded-xl border border-[#27272A] bg-[#111114]" />
      ) : appsQuery.isError ? (
        <div className="rounded-xl border border-red-500/30 bg-[#111114] p-4 text-sm text-red-200 flex items-center justify-between">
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
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-8 text-center text-sm text-[#A1A1AA]">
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
              <kbd className="rounded bg-[#18181B] px-1.5 py-0.5">n</kbd> to add one.
            </>
          )}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-[#27272A] bg-[#111114]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                <tr>
                  <th className="w-8 px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={selectedIds.length > 0 && selectedIds.length === items.length}
                      onChange={(e) => toggleAll(e.target.checked)}
                    />
                  </th>
                  <th className="px-3 py-2.5">Company</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Source</th>
                  <th className="px-3 py-2.5">Applied</th>
                  <th className="px-3 py-2.5">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A]">
                {items.map((app) => {
                  const pad = density === "compact" ? "py-1.5" : "py-2.5";
                  return (
                    <tr key={app.id} className="hover:bg-[#18181B]/60">
                      <td className={`px-3 ${pad}`}>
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
                          className="text-[#FAFAFA] hover:text-[#B7F34A]"
                        >
                          {app.company_name_snapshot}
                        </Link>
                      </td>
                      <td className={`px-3 ${pad} text-[#FAFAFA]`}>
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
                      <td className={`px-3 ${pad} text-xs text-[#A1A1AA]`}>{app.source}</td>
                      <td className={`px-3 ${pad} text-xs text-[#A1A1AA] tabular-nums`}>
                        {formatShortDate(app.applied_on)}
                      </td>
                      <td className={`px-3 ${pad}`}>
                        {app.job_url && isSafeHttpUrl(app.job_url) ? (
                          <a
                            href={app.job_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open job posting for ${app.title}`}
                            className="inline-flex text-[#A1A1AA] hover:text-[#B7F34A]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="text-xs text-[#71717A]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked rows */}
          <div className="space-y-2 md:hidden">
            {items.map((app) => (
              <Link
                key={app.id}
                to={`/applications/${app.id}`}
                className="block rounded-xl border border-[#27272A] bg-[#111114] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#FAFAFA]">
                      {app.company_name_snapshot}
                    </div>
                    <div className="text-xs text-[#A1A1AA]">{app.title}</div>
                  </div>
                  <StatusBadge status={app.status} compact />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-[#A1A1AA] tabular-nums">
                  <PriorityDot priority={app.priority} />
                  <span>Applied {formatShortDate(app.applied_on)}</span>
                </div>
              </Link>
            ))}
          </div>

          {/* Pagination */}
          {total > limit && (
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>
                Showing {page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setFilter("page", String(page - 1))}
                  className="rounded border border-[#27272A] px-2.5 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={(page + 1) * limit >= total}
                  onClick={() => setFilter("page", String(page + 1))}
                  className="rounded border border-[#27272A] px-2.5 py-1 disabled:opacity-40"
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
