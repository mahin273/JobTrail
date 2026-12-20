import {
  ApplicationStatusSchema,
  type ApplicationStatus,
  type ApplicationSummary,
} from "@jobtrail/contracts";
import {
  Archive,
  Bookmark,
  ExternalLink,
  Kanban,
  Pencil,
  Scale,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApplications, useBulkApplications, useTags } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import { Input } from "../../components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table.js";
import { formatShortDate } from "../../lib/dates.js";
import { isSafeHttpUrl } from "../../lib/urls.js";
import { ApplicationEditModal } from "../applications/ApplicationEditModal.js";
import { APPLICATION_SOURCES } from "../applications/applicationOptions.js";
import { OfferCompareDialog } from "./OfferCompareDialog.js";

interface SavedView {
  id: string;
  name: string;
  query: string;
}

const SAVED_VIEWS_KEY = "jobtrail:saved-views";

const BUILTIN_VIEWS: SavedView[] = [
  { id: "preset-all", name: "All active", query: "" },
  { id: "preset-p1", name: "P1 High", query: "priority=1" },
  { id: "preset-interviewing", name: "Interviewing", query: "status=interviewing" },
  { id: "preset-offers", name: "Offers", query: "status=offer" },
  { id: "preset-stale", name: "Stale 21d+", query: "stale=true" },
];

function loadCustomViews(): SavedView[] {
  try {
    const raw =
      typeof window !== "undefined" && typeof window.localStorage?.getItem === "function"
        ? window.localStorage.getItem(SAVED_VIEWS_KEY)
        : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is SavedView =>
        Boolean(v && typeof v === "object" && typeof v.id === "string" && typeof v.name === "string" && typeof v.query === "string"),
    );
  } catch {
    return [];
  }
}

function saveCustomViews(views: SavedView[]): void {
  try {
    if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(views));
    }
  } catch {
    // Ignore storage errors in private mode.
  }
}

export function TablePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ApplicationStatus>("rejected");
  const [editingApp, setEditingApp] = useState<ApplicationSummary | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [customViews, setCustomViews] = useState<SavedView[]>(() => loadCustomViews());

  const { pushToast } = useToast();
  const bulkMut = useBulkApplications();
  const tagsQuery = useTags();
  const offersQuery = useApplications({ status: ["offer"], archived: "exclude", limit: 50 });
  const offers = useMemo(
    () => (offersQuery.data?.items ?? []).filter((a) => a.status === "offer"),
    [offersQuery.data?.items],
  );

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

  const currentFilterQuery = useMemo(() => {
    const sp = new URLSearchParams(searchParams);
    sp.delete("page");
    return sp.toString();
  }, [searchParams]);

  const boardUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (source) sp.set("source", source);
    if (priority) sp.set("priority", priority);
    if (tag) sp.set("tag", tag);
    const qs = sp.toString();
    return qs ? `/board?${qs}` : "/board";
  }, [source, priority, tag]);

  const handleSaveCurrentView = () => {
    if (!currentFilterQuery) return;
    const defaultName = activeChips.map((c) => c.label.split(": ")[1] ?? c.label).join(" · ");
    const viewName = (defaultName || "Custom view").slice(0, 32);
    const next: SavedView = {
      id: `custom-${Date.now()}`,
      name: viewName,
      query: currentFilterQuery,
    };
    const updated = [...customViews, next];
    setCustomViews(updated);
    saveCustomViews(updated);
    pushToast({ variant: "success", message: `Saved view "${viewName}"` });
  };

  const handleDeleteCustomView = (id: string) => {
    const updated = customViews.filter((v) => v.id !== id);
    setCustomViews(updated);
    saveCustomViews(updated);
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
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Applications</h1>
          <p className="text-xs text-zinc-500 tabular-nums">{total} tracked record(s)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {offers.length > 0 && (
            <Button variant="outline" onClick={() => setCompareOpen(true)}>
              <Scale className="h-3.5 w-3.5 text-emerald-400" />
              Compare offers ({offers.length})
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to={boardUrl}>
              <Kanban className="h-3.5 w-3.5 text-zinc-400" />
              Board view
            </Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
            Density: {density}
          </Button>
        </div>
      </div>

      {/* Saved Views */}
      <div className="flex flex-wrap items-center gap-1.5">
        {BUILTIN_VIEWS.map((v) => {
          const active = currentFilterQuery === v.query;
          return (
            <Button
              key={v.id}
              variant={active ? "secondary" : "outline"}
              size="sm"
              onClick={() => setSearchParams(new URLSearchParams(v.query))}
              className="h-7 text-xs"
            >
              {v.name}
            </Button>
          );
        })}
        {customViews.map((v) => {
          const active = currentFilterQuery === v.query;
          return (
            <div key={v.id} className="inline-flex items-center">
              <Button
                variant={active ? "secondary" : "outline"}
                size="sm"
                onClick={() => setSearchParams(new URLSearchParams(v.query))}
                className="h-7 rounded-r-none text-xs"
              >
                <Bookmark className="h-3 w-3 text-zinc-400" />
                {v.name}
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Remove saved view ${v.name}`}
                onClick={() => handleDeleteCustomView(v.id)}
                className="h-7 rounded-l-none border-l-0 px-1.5 text-zinc-500 hover:text-zinc-100"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          );
        })}
        {currentFilterQuery &&
          !BUILTIN_VIEWS.some((v) => v.query === currentFilterQuery) &&
          !customViews.some((v) => v.query === currentFilterQuery) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSaveCurrentView}
              className="h-7 text-xs text-zinc-300"
            >
              <Bookmark className="h-3 w-3" />
              Save view
            </Button>
          )}
      </div>

      {/* FilterBar (URL-synced) */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <Input
            type="search"
            aria-label="Filter by keyword"
            value={q}
            onChange={(e) => setFilter("q", e.target.value)}
            placeholder="Search company, role, JD…"
            className="h-8 w-full sm:w-56 text-xs"
          />

          <Select
            value={status || "__all__"}
            onValueChange={(v) => setFilter("status", v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Filter by status" className="h-8 w-[140px]">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All statuses</SelectItem>
              {ApplicationStatusSchema.options.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={source || "__all__"}
            onValueChange={(v) => setFilter("source", v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Filter by source" className="h-8 w-[135px]">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All sources</SelectItem>
              {APPLICATION_SOURCES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={priority || "__all__"}
            onValueChange={(v) => setFilter("priority", v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Filter by priority" className="h-8 w-[125px]">
              <SelectValue placeholder="All priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All priorities</SelectItem>
              <SelectItem value="1">P1</SelectItem>
              <SelectItem value="2">P2</SelectItem>
              <SelectItem value="3">P3</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={tag || "__all__"}
            onValueChange={(v) => setFilter("tag", v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Filter by tag" className="h-8 w-[125px]">
              <SelectValue placeholder="All tags" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All tags</SelectItem>
              {(tagsQuery.data?.items ?? []).map((t) => (
                <SelectItem key={t.id} value={t.name}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={archived}
            onValueChange={(v) => setFilter("archived", v)}
          >
            <SelectTrigger aria-label="Filter archived" className="h-8 w-[145px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="exclude">Active only</SelectItem>
              <SelectItem value="only">Archived only</SelectItem>
              <SelectItem value="include">Include archived</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sort}
            onValueChange={(v) => setFilter("sort", v)}
          >
            <SelectTrigger aria-label="Sort by" className="h-8 w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="-updated_at">Recently updated</SelectItem>
              <SelectItem value="-applied_on">Newest applied</SelectItem>
              <SelectItem value="applied_on">Oldest applied</SelectItem>
              <SelectItem value="company">Company A–Z</SelectItem>
              <SelectItem value="priority">Priority P1–P3</SelectItem>
              <SelectItem value="deadline_on">Deadline soonest</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((c) => (
            <Button
              key={c.key}
              variant="outline"
              size="sm"
              onClick={() => setFilter(c.key, "")}
              className="rounded-full"
            >
              <span>{c.label}</span>
              <X className="h-3 w-3 text-zinc-400" />
            </Button>
          ))}
          <Button variant="link" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      )}

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-xs">
          <span className="font-semibold text-zinc-100">{selectedIds.length} selected</span>
          <Button variant="outline" size="sm" onClick={() => void runBulkArchive()}>
            <Archive className="h-3.5 w-3.5" />
            Archive
          </Button>
          <div className="flex items-center gap-1.5">
            <Select
              value={bulkStatus}
              onValueChange={(v) => setBulkStatus(v as ApplicationStatus)}
            >
              <SelectTrigger aria-label="Bulk status target" className="h-7 w-[135px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ApplicationStatusSchema.options.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={() => void runBulkStatus()}>
              Set status
            </Button>
          </div>
        </div>
      )}

      {appsQuery.isLoading ? (
        <div className="jt-panel h-64 animate-pulse rounded-lg" />
      ) : appsQuery.isError ? (
        <Alert variant="destructive">
          <span>Failed to load applications.</span>
          <Button variant="outline" size="sm" onClick={() => void appsQuery.refetch()}>
            Retry
          </Button>
        </Alert>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            {activeChips.length > 0 ? (
              <>
                No applications match these filters.{" "}
                <Button variant="link" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              </>
            ) : (
              <>
                No applications yet — press{" "}
                <kbd className="jt-kbd font-mono">n</kbd> to add one.
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden md:block overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10 px-4">
                    <Checkbox
                      aria-label="Select all"
                      checked={selectedIds.length > 0 && selectedIds.length === items.length}
                      onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                    />
                  </TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Applied</TableHead>
                  <TableHead className="px-4 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((app) => {
                  const pad = density === "compact" ? "py-1.5" : "py-2.5";
                  return (
                    <TableRow key={app.id}>
                      <TableCell className={`px-4 ${pad}`}>
                        <Checkbox
                          aria-label={`Select ${app.company_name_snapshot} ${app.title}`}
                          checked={selectedIds.includes(app.id)}
                          onCheckedChange={() => toggleOne(app.id)}
                        />
                      </TableCell>
                      <TableCell className={`${pad} font-medium`}>
                        <Link
                          to={`/applications/${app.id}`}
                          className="inline-flex items-center gap-2.5 text-[#FAFAFA] hover:underline"
                        >
                          <CompanyAvatar name={app.company_name_snapshot} size="sm" />
                          <span>{app.company_name_snapshot}</span>
                        </Link>
                      </TableCell>
                      <TableCell className={`${pad} text-zinc-300`}>
                        <Link to={`/applications/${app.id}`} className="hover:underline">
                          {app.title}
                        </Link>
                      </TableCell>
                      <TableCell className={pad}>
                        <StatusBadge status={app.status} compact />
                      </TableCell>
                      <TableCell className={pad}>
                        <PriorityDot priority={app.priority} />
                      </TableCell>
                      <TableCell className={`${pad} text-xs text-zinc-400`}>
                        {app.source.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className={`${pad} font-mono text-xs text-zinc-400 tabular-nums`}>
                        {formatShortDate(app.applied_on)}
                      </TableCell>
                      <TableCell className={`px-4 ${pad} text-right`}>
                        <div className="inline-flex items-center justify-end gap-1">
                          {app.job_url && isSafeHttpUrl(app.job_url) ? (
                            <a
                              href={app.job_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open job posting for ${app.title}`}
                              title="Open job posting"
                              className="inline-flex rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setEditingApp(app)}
                            aria-label={`Edit ${app.company_name_snapshot} ${app.title}`}
                            title="Edit application"
                            className="inline-flex rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          {/* Mobile stacked rows */}
          <div className="space-y-2.5 md:hidden">
            {items.map((app) => (
              <div key={app.id} className="jt-card rounded-lg p-3.5">
                <Link to={`/applications/${app.id}`} className="block">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CompanyAvatar name={app.company_name_snapshot} size="md" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#FAFAFA]">
                          {app.company_name_snapshot}
                        </div>
                        <div className="truncate text-xs text-zinc-400">{app.title}</div>
                      </div>
                    </div>
                    <StatusBadge status={app.status} compact />
                  </div>
                </Link>
                <div className="mt-2.5 flex items-center justify-between border-t border-zinc-800 pt-2 text-xs text-zinc-400 tabular-nums">
                  <PriorityDot priority={app.priority} />
                  <div className="flex items-center gap-3">
                    <span>Applied {formatShortDate(app.applied_on)}</span>
                    <button
                      type="button"
                      onClick={() => setEditingApp(app)}
                      aria-label={`Edit ${app.company_name_snapshot} ${app.title} (mobile)`}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-900 hover:text-white"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {total > limit && (
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="tabular-nums">
                Showing {page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setFilter("page", String(page - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={(page + 1) * limit >= total}
                  onClick={() => setFilter("page", String(page + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ApplicationEditModal
        application={editingApp}
        open={Boolean(editingApp)}
        onClose={() => setEditingApp(null)}
      />
      <OfferCompareDialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        offers={offers}
      />
    </div>
  );
}
