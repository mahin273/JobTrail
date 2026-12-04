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
import { Bell, ChevronDown, ChevronRight, MapPin, MoreHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApplications, useChangeApplicationStatus } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { getStatusDotClass, getStatusLabel } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { daysSince } from "../../lib/dates.js";

const STAGE_ORDER: Record<ApplicationStatus, number> = {
  wishlist: 0,
  applied: 1,
  screening: 2,
  assessment: 3,
  interviewing: 4,
  offer: 5,
  accepted: 6,
  rejected: 6,
  withdrawn: 6,
  ghosted: 6,
};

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
  const [sourceFilter, setSourceFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const { pushToast } = useToast();
  const changeStatus = useChangeApplicationStatus();
  const appsQuery = useApplications({
    archived: "exclude",
    limit: 200,
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(priorityFilter ? { priority: priorityFilter } : {}),
  });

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
    const isBackward = STAGE_ORDER[to] < STAGE_ORDER[from] && STAGE_ORDER[from] <= 5;
    setLiveAnnouncement(`Moved ${app.company_name_snapshot} to ${getStatusLabel(to)}`);

    try {
      await changeStatus.mutateAsync({ id: app.id, to });
      if (isBackward) {
        pushToast({
          message: `Moved ${app.company_name_snapshot} back to ${getStatusLabel(to)}`,
          actionLabel: "Undo",
          onAction: () => {
            void changeStatus.mutateAsync({ id: app.id, to: from });
          },
        });
      }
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
            <p className="text-xs text-[#71717A]">Drag cards across stages or use card menu</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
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
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="jt-input rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value="">All priorities</option>
              <option value="1">P1 High</option>
              <option value="2">P2 Normal</option>
              <option value="3">P3 Low</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowClosed((v) => !v)}
          className="jt-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#D4D4D8]"
        >
          {showClosed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          Closed ({closedCount})
        </button>
      </div>

      {appsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {ACTIVE_STATUSES.map((s) => (
            <div
              key={s}
              className="jt-panel h-72 animate-pulse rounded-2xl"
            />
          ))}
        </div>
      ) : appsQuery.isError ? (
        <div className="jt-panel rounded-2xl border-red-500/30 p-4 text-sm text-red-200 flex items-center justify-between">
          <span>Could not load board.</span>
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
          No applications yet — press <kbd className="jt-kbd font-mono">n</kbd> to add one.
        </div>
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
            <div className="mt-3 border-t border-white/[0.07] pt-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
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
            {activeCard ? <CardContent app={activeCard} onMove={() => {}} isOverlay /> : null}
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
          ? "border-[#B7F34A]/60 bg-zinc-900/60"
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
        <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] font-medium text-[#A1A1AA] tabular-nums">
          {cards.length}
        </span>
      </div>

      <div className="mt-1.5 flex-1 space-y-2.5 min-h-[120px]">
        {cards.length === 0 ? (
          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-white/[0.06] text-[11px] text-[#52525B]">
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

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? "opacity-35" : ""}
      {...attributes}
      {...listeners}
    >
      <CardContent app={app} onMove={onMove} />
    </div>
  );
}

function CardContent({
  app,
  onMove,
  isOverlay = false,
}: {
  app: ApplicationSummary;
  onMove: (app: ApplicationSummary, to: ApplicationStatus) => void;
  isOverlay?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ageDays = daysSince(app.last_activity_at);
  const salaryLabel = formatCompactSalary(app);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16 }}
      className={`jt-card relative rounded-md bg-black p-3 text-left ${
        isOverlay
          ? "border-[#B7F34A]/70 shadow-2xl ring-1 ring-[#B7F34A]/50"
          : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CompanyAvatar name={app.company_name_snapshot} size="sm" />
          <Link
            to={`/applications/${app.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            className="truncate text-xs font-semibold text-[#FAFAFA] hover:text-[#B7F34A]"
          >
            {app.company_name_snapshot}
          </Link>
        </div>
        {!isOverlay && (
          <button
            type="button"
            aria-label={`Move ${app.company_name_snapshot} ${app.title}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            className="rounded-md p-1 text-[#71717A] transition-colors hover:bg-white/[0.08] hover:text-[#FAFAFA]"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <Link
        to={`/applications/${app.id}`}
        onPointerDown={(e) => e.stopPropagation()}
        className="mt-2 block text-[13px] font-medium leading-snug text-[#D4D4D8] hover:text-[#FAFAFA] line-clamp-2"
      >
        {app.title}
      </Link>

      {(app.work_mode || app.location || salaryLabel) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-[#A1A1AA]">
          {(app.location || app.work_mode) && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5">
              <MapPin className="h-2.5 w-2.5 text-[#71717A]" />
              <span className="truncate max-w-[130px]">
                {[app.location, app.work_mode].filter(Boolean).join(" · ")}
              </span>
            </span>
          )}
          {salaryLabel && (
            <span className="rounded-md border border-emerald-400/20 bg-emerald-400/[0.08] px-1.5 py-0.5 font-mono text-emerald-300">
              {salaryLabel}
            </span>
          )}
        </div>
      )}

      {app.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {app.tags.slice(0, 2).map((t) => (
            <span
              key={t.id}
              className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-[#A1A1AA]"
            >
              #{t.name}
            </span>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-[#71717A] tabular-nums">
        <PriorityDot priority={app.priority} />
        <span className="font-mono">{ageDays}d ago</span>
      </div>

      {app.next_reminder && (
        <div className="mt-2 flex items-center gap-1.5 truncate rounded-lg border border-amber-400/20 bg-amber-400/[0.08] px-2 py-1 text-[10px] font-medium text-amber-200">
          <Bell className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">{app.next_reminder.title}</span>
        </div>
      )}

      {menuOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-2 top-8 z-20 w-44 rounded-xl border border-white/[0.12] bg-[#141418]/95 p-1.5 backdrop-blur-xl shadow-2xl"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            Move to…
          </div>
          {ApplicationStatusSchema.options
            .filter((s) => s !== app.status)
            .map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onMove(app, s);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[#FAFAFA] hover:bg-white/[0.08]"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${getStatusDotClass(s)}`} />
                {getStatusLabel(s)}
              </button>
            ))}
        </div>
      )}
    </motion.div>
  );
}
