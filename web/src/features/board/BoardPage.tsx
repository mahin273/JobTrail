import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  ACTIVE_STATUSES,
  ApplicationStatusSchema,
  CLOSED_STATUSES,
  type ApplicationStatus,
  type ApplicationSummary,
} from "@jobtrail/contracts";
import { motion } from "framer-motion";
import { Bell, ChevronDown, ChevronRight, MapPin, MoreHorizontal, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApplications, useChangeApplicationStatus, useTags } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { getStatusDotClass, getStatusLabel } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import { daysSince } from "../../lib/dates.js";

function formatCompactSalary(app: ApplicationSummary): string | null {
  if (app.salary_min == null && app.salary_max == null) return null;
  const cur = app.salary_currency ?? "";
  const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  if (app.salary_min != null && app.salary_max != null) {
    return `${cur} ${fmt(app.salary_min)}–${fmt(app.salary_max)}`.trim();
  }
  const single = app.salary_max ?? app.salary_min!;
  return `${cur} ${fmt(single)}`.trim();
}

export function BoardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sourceFilter = searchParams.get("source") ?? "";
  const priorityFilter = searchParams.get("priority") ?? "";
  const tagFilter = searchParams.get("tag") ?? "";
  const showClosed = searchParams.get("closed") === "true";
  const [activeId, setActiveId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const { pushToast } = useToast();
  const changeStatus = useChangeApplicationStatus();
  const tagsQuery = useTags();
  const appsQuery = useApplications({
    archived: "exclude",
    limit: 200,
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(priorityFilter ? { priority: priorityFilter } : {}),
    ...(tagFilter ? { tag: tagFilter } : {}),
  });

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const tableUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (sourceFilter) sp.set("source", sourceFilter);
    if (priorityFilter) sp.set("priority", priorityFilter);
    if (tagFilter) sp.set("tag", tagFilter);
    const qs = sp.toString();
    return qs ? `/applications?${qs}` : "/applications";
  }, [sourceFilter, priorityFilter, tagFilter]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const items = useMemo(() => appsQuery.data?.items ?? [], [appsQuery.data?.items]);
  const byStatus = useMemo(() => {
    const map = new Map<ApplicationStatus, ApplicationSummary[]>();
    for (const s of ApplicationStatusSchema.options) map.set(s, []);
    for (const app of items) {
      map.get(app.status)?.push(app);
    }
    return map;
  }, [items]);

  const activeCard = activeId ? items.find((i) => i.id === activeId) ?? null : null;

  const moveCard = async (app: ApplicationSummary, to: ApplicationStatus) => {
    if (app.status === to) return;
    const from = app.status;
    setLiveAnnouncement(`Moved ${app.company_name_snapshot} to ${getStatusLabel(to)}`);

    try {
      await changeStatus.mutateAsync({ id: app.id, to });
      pushToast({
        message: `Moved ${app.company_name_snapshot} to ${getStatusLabel(to)}`,
        actionLabel: "Undo",
        onAction: () => {
          void changeStatus.mutateAsync({ id: app.id, to: from });
        },
      });
    } catch {
      pushToast({
        variant: "error",
        message: `Could not move ${app.company_name_snapshot} to ${getStatusLabel(to)}. Reverted.`,
      });
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    if (!event.over) return;
    const cardId = String(event.active.id);
    const targetStatus = String(event.over.id) as ApplicationStatus;
    const app = items.find((i) => i.id === cardId);
    if (app && app.status !== targetStatus) {
      void moveCard(app, targetStatus);
    }
  };

  const closedCount = CLOSED_STATUSES.reduce(
    (sum, s) => sum + (byStatus.get(s)?.length ?? 0),
    0,
  );

  return (
    <div className="w-full space-y-5">
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.02em]">Pipeline Board</h1>
            <p className="text-xs text-zinc-500">Drag cards across stages or use card menu</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={sourceFilter || "__all__"}
              onValueChange={(v) => setFilter("source", v === "__all__" ? "" : v)}
            >
              <SelectTrigger aria-label="Filter by source" className="h-8 w-[140px]">
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All sources</SelectItem>
                <SelectItem value="linkedin">LinkedIn</SelectItem>
                <SelectItem value="company_site">Company site</SelectItem>
                <SelectItem value="referral">Referral</SelectItem>
                <SelectItem value="indeed">Indeed</SelectItem>
                <SelectItem value="bdjobs">BDJobs</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={priorityFilter || "__all__"}
              onValueChange={(v) => setFilter("priority", v === "__all__" ? "" : v)}
            >
              <SelectTrigger aria-label="Filter by priority" className="h-8 w-[135px]">
                <SelectValue placeholder="All priorities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All priorities</SelectItem>
                <SelectItem value="1">P1 High</SelectItem>
                <SelectItem value="2">P2 Normal</SelectItem>
                <SelectItem value="3">P3 Low</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={tagFilter || "__all__"}
              onValueChange={(v) => setFilter("tag", v === "__all__" ? "" : v)}
            >
              <SelectTrigger aria-label="Filter by tag" className="h-8 w-[130px]">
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to={tableUrl}>
              <Table2 className="h-3.5 w-3.5 text-zinc-400" />
              Table view
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setFilter("closed", showClosed ? "" : "true")}>
          {showClosed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          Closed ({closedCount})
          </Button>
        </div>
      </div>

      {appsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {ACTIVE_STATUSES.map((s) => (
            <div key={s} className="jt-panel h-72 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : appsQuery.isError ? (
        <Alert variant="destructive">
          <span>Could not load board.</span>
          <Button variant="outline" size="sm" onClick={() => void appsQuery.refetch()}>
            Retry
          </Button>
        </Alert>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            No applications yet — press <kbd className="jt-kbd font-mono">n</kbd> to add one.
          </CardContent>
        </Card>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3.5 overflow-x-auto pb-4">
            {ACTIVE_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                cards={byStatus.get(status) ?? []}
                onMove={moveCard}
              />
            ))}
          </div>

          {showClosed && (
            <div className="mt-3 border-t border-zinc-800 pt-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-zinc-400">
                Closed stages
              </h2>
              <div className="flex gap-3.5 overflow-x-auto pb-4">
                {CLOSED_STATUSES.map((status) => (
                  <KanbanColumn
                    key={status}
                    status={status}
                    cards={byStatus.get(status) ?? []}
                    onMove={moveCard}
                  />
                ))}
              </div>
            </div>
          )}

          <DragOverlay>
            {activeCard ? <CardContentItem app={activeCard} onMove={() => {}} isOverlay /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

function KanbanColumn({
  status,
  cards,
  onMove,
}: {
  status: ApplicationStatus;
  cards: ApplicationSummary[];
  onMove: (app: ApplicationSummary, to: ApplicationStatus) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <motion.section
      ref={setNodeRef}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      aria-label={`${getStatusLabel(status)} column`}
      className={`flex min-w-[250px] flex-1 shrink-0 flex-col rounded-lg border p-2.5 transition-colors ${
        isOver
          ? "border-zinc-400 bg-zinc-900/60"
          : "border-zinc-800/90 bg-zinc-950"
      }`}
    >
      <div className="flex items-center justify-between px-1.5 py-1.5">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${getStatusDotClass(status)}`} />
          <span className="text-xs font-semibold tracking-tight text-[#FAFAFA]">
            {getStatusLabel(status)}
          </span>
        </div>
        <Badge variant="secondary" className="font-mono tabular-nums">
          {cards.length}
        </Badge>
      </div>

      <div className="mt-1.5 flex-1 space-y-2.5 min-h-[120px]">
        {cards.length === 0 ? (
          <div className="flex h-24 items-center justify-center rounded-md border border-dashed border-zinc-800 text-[11px] text-zinc-600">
            Drop here
          </div>
        ) : (
          cards.map((app) => <DraggableCard key={app.id} app={app} onMove={onMove} />)
        )}
      </div>
    </motion.section>
  );
}

function DraggableCard({
  app,
  onMove,
}: {
  app: ApplicationSummary;
  onMove: (app: ApplicationSummary, to: ApplicationStatus) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: app.id,
  });

  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? "opacity-35" : ""}
      {...attributes}
      {...listeners}
    >
      <CardContentItem app={app} onMove={onMove} />
    </div>
  );
}

function CardContentItem({
  app,
  onMove,
  isOverlay = false,
}: {
  app: ApplicationSummary;
  onMove: (app: ApplicationSummary, to: ApplicationStatus) => void;
  isOverlay?: boolean;
}) {
  const ageDays = daysSince(app.last_activity_at);
  const salaryLabel = formatCompactSalary(app);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16 }}
      className={`jt-card relative rounded-md bg-black p-3 text-left ${
        isOverlay ? "border-zinc-400 shadow-2xl ring-1 ring-zinc-400/50" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CompanyAvatar name={app.company_name_snapshot} size="sm" />
          <Link
            to={`/applications/${app.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            className="truncate text-xs font-semibold text-[#FAFAFA] hover:underline"
          >
            {app.company_name_snapshot}
          </Link>
        </div>

        {!isOverlay && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${app.company_name_snapshot} ${app.title}`}
                onPointerDown={(e) => e.stopPropagation()}
                className="h-6 w-6 text-zinc-500 hover:text-zinc-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <DropdownMenuLabel>Move to…</DropdownMenuLabel>
              {ApplicationStatusSchema.options
                .filter((s) => s !== app.status)
                .map((s) => (
                  <DropdownMenuItem key={s} onSelect={() => onMove(app, s)}>
                    <span className={`h-1.5 w-1.5 rounded-full ${getStatusDotClass(s)}`} />
                    <span>{getStatusLabel(s)}</span>
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <Link
        to={`/applications/${app.id}`}
        onPointerDown={(e) => e.stopPropagation()}
        className="mt-2 block text-[13px] font-medium leading-snug text-zinc-300 hover:text-[#FAFAFA] line-clamp-2"
      >
        {app.title}
      </Link>

      {(app.work_mode || app.location || salaryLabel) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
          {(app.location || app.work_mode) && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              <MapPin className="h-2.5 w-2.5 text-zinc-500" />
              <span className="truncate max-w-[130px]">
                {[app.location, app.work_mode].filter(Boolean).join(" · ")}
              </span>
            </Badge>
          )}
          {salaryLabel && (
            <Badge variant="accent" className="px-1.5 py-0 font-mono text-[10px]">
              {salaryLabel}
            </Badge>
          )}
        </div>
      )}

      {app.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {app.tags.slice(0, 2).map((t) => (
            <Badge key={t.id} variant="outline" className="px-1.5 py-0 text-[10px] text-zinc-400">
              #{t.name}
            </Badge>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between border-t border-zinc-800/80 pt-2 text-[11px] text-zinc-500 tabular-nums">
        <PriorityDot priority={app.priority} />
        <span className="font-mono">{ageDays}d ago</span>
      </div>

      {app.next_reminder && (
        <div className="mt-2 flex items-center gap-1.5 truncate rounded border border-amber-500/25 bg-amber-500/[0.08] px-2 py-1 text-[10px] font-medium text-amber-200">
          <Bell className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">{app.next_reminder.title}</span>
        </div>
      )}
    </motion.div>
  );
}
