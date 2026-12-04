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
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApplications, useChangeApplicationStatus } from "../../api/hooks.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { getStatusLabel, StatusBadge } from "../../components/StatusBadge.js";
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
    <div className="space-y-4">
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold">Board</h1>
          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1 text-xs text-[#FAFAFA]"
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
            className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1 text-xs text-[#FAFAFA]"
          >
            <option value="">All priorities</option>
            <option value="1">P1 High</option>
            <option value="2">P2 Normal</option>
            <option value="3">P3 Low</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowClosed((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1 text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
        >
          {showClosed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          Closed ({closedCount})
        </button>
      </div>

      {appsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {ACTIVE_STATUSES.map((s) => (
            <div
              key={s}
              className="h-64 animate-pulse rounded-xl border border-[#27272A] bg-[#111114]"
            />
          ))}
        </div>
      ) : appsQuery.isError ? (
        <div className="rounded-xl border border-red-500/30 bg-[#111114] p-4 text-sm text-red-200 flex items-center justify-between">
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
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-8 text-center text-sm text-[#A1A1AA]">
          No applications yet — press <kbd className="rounded bg-[#18181B] px-1.5 py-0.5">n</kbd> to
          add one.
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3 overflow-x-auto pb-4">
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
            <div className="mt-2 border-t border-[#27272A] pt-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Closed stages
              </h2>
              <div className="flex gap-3 overflow-x-auto pb-4">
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
    <section
      ref={setNodeRef}
      aria-label={`${getStatusLabel(status)} column`}
      className={`flex w-64 shrink-0 flex-col rounded-xl border p-2.5 transition-colors ${
        isOver
          ? "border-[#B7F34A] bg-[#18181B]"
          : "border-[#27272A] bg-[#111114]"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between px-1">
        <StatusBadge status={status} compact />
        <span className="text-xs font-medium text-[#A1A1AA] tabular-nums">{cards.length}</span>
      </div>

      <div className="flex flex-1 flex-col gap-2 min-h-[120px]">
        {cards.map((app) => (
          <DraggableCard key={app.id} app={app} onMove={onMove} />
        ))}
      </div>
    </section>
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
      className={isDragging ? "opacity-40" : ""}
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

  return (
    <div
      className={`relative rounded-lg border border-[#27272A] bg-[#18181B] p-2.5 text-left ${
        isOverlay ? "shadow-2xl ring-1 ring-[#B7F34A]" : "hover:border-[#3F3F46]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/applications/${app.id}`}
          onPointerDown={(e) => e.stopPropagation()}
          className="text-xs font-semibold text-[#FAFAFA] hover:text-[#B7F34A] line-clamp-1"
        >
          {app.company_name_snapshot}
        </Link>
        {!isOverlay && (
          <button
            type="button"
            aria-label={`Move ${app.company_name_snapshot} ${app.title}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            className="rounded p-0.5 text-[#A1A1AA] hover:bg-[#27272A] hover:text-[#FAFAFA]"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-0.5 text-xs text-[#A1A1AA] line-clamp-2">{app.title}</div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#A1A1AA] tabular-nums">
        <PriorityDot priority={app.priority} />
        <span>{ageDays}d</span>
      </div>

      {app.next_reminder && (
        <div className="mt-1.5 truncate rounded bg-[#09090B] px-1.5 py-0.5 text-[10px] text-amber-300">
          {app.next_reminder.title}
        </div>
      )}

      {menuOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-1 top-7 z-20 w-40 rounded-lg border border-[#27272A] bg-[#09090B] p-1 shadow-xl"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase text-[#71717A]">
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
                className="block w-full rounded px-2 py-1 text-left text-xs text-[#FAFAFA] hover:bg-[#18181B]"
              >
                {getStatusLabel(s)}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
