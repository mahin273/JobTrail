import type { ApplicationStatus } from "@jobtrail/contracts";
import {
  Bookmark,
  CheckCircle2,
  ClipboardList,
  Ghost,
  Gift,
  Phone,
  Send,
  Undo2,
  Users,
  XCircle,
} from "lucide-react";

const STATUS_META: Record<
  ApplicationStatus,
  { label: string; Icon: typeof Bookmark; classes: string }
> = {
  wishlist: {
    label: "Wishlist",
    Icon: Bookmark,
    classes: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  },
  applied: {
    label: "Applied",
    Icon: Send,
    classes: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  },
  screening: {
    label: "Screening",
    Icon: Phone,
    classes: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  assessment: {
    label: "Assessment",
    Icon: ClipboardList,
    classes: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  interviewing: {
    label: "Interviewing",
    Icon: Users,
    classes: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  offer: {
    label: "Offer",
    Icon: Gift,
    classes: "bg-green-500/15 text-green-300 border-green-500/30",
  },
  accepted: {
    label: "Accepted",
    Icon: CheckCircle2,
    classes: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  rejected: {
    label: "Rejected",
    Icon: XCircle,
    classes: "bg-red-500/15 text-red-300 border-red-500/30",
  },
  withdrawn: {
    label: "Withdrawn",
    Icon: Undo2,
    classes: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  },
  ghosted: {
    label: "Ghosted",
    Icon: Ghost,
    classes: "bg-zinc-600/20 text-zinc-400 border-zinc-600/40",
  },
};

export function getStatusLabel(status: ApplicationStatus): string {
  return STATUS_META[status]?.label ?? status;
}

export function StatusBadge({
  status,
  compact = false,
}: {
  status: ApplicationStatus;
  compact?: boolean;
}) {
  const meta = STATUS_META[status] ?? STATUS_META.applied;
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium ${meta.classes} ${
        compact ? "px-1.5 py-0.5 text-xs" : "px-2 py-0.5 text-xs"
      }`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
