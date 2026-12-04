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
  { label: string; Icon: typeof Bookmark; classes: string; dotColor: string }
> = {
  wishlist: {
    label: "Wishlist",
    Icon: Bookmark,
    classes: "bg-slate-400/10 text-slate-300 border-slate-400/20",
    dotColor: "bg-slate-400",
  },
  applied: {
    label: "Applied",
    Icon: Send,
    classes: "bg-blue-400/10 text-blue-300 border-blue-400/25",
    dotColor: "bg-blue-400",
  },
  screening: {
    label: "Screening",
    Icon: Phone,
    classes: "bg-cyan-400/10 text-cyan-300 border-cyan-400/25",
    dotColor: "bg-cyan-400",
  },
  assessment: {
    label: "Assessment",
    Icon: ClipboardList,
    classes: "bg-violet-400/10 text-violet-300 border-violet-400/25",
    dotColor: "bg-violet-400",
  },
  interviewing: {
    label: "Interviewing",
    Icon: Users,
    classes: "bg-amber-400/10 text-amber-300 border-amber-400/25",
    dotColor: "bg-amber-400",
  },
  offer: {
    label: "Offer",
    Icon: Gift,
    classes: "bg-[#B7F34A]/12 text-[#B7F34A] border-[#B7F34A]/30",
    dotColor: "bg-[#B7F34A]",
  },
  accepted: {
    label: "Accepted",
    Icon: CheckCircle2,
    classes: "bg-emerald-400/12 text-emerald-300 border-emerald-400/30",
    dotColor: "bg-emerald-400",
  },
  rejected: {
    label: "Rejected",
    Icon: XCircle,
    classes: "bg-red-400/10 text-red-300 border-red-400/25",
    dotColor: "bg-red-400",
  },
  withdrawn: {
    label: "Withdrawn",
    Icon: Undo2,
    classes: "bg-zinc-400/10 text-zinc-300 border-zinc-400/20",
    dotColor: "bg-zinc-400",
  },
  ghosted: {
    label: "Ghosted",
    Icon: Ghost,
    classes: "bg-zinc-500/15 text-zinc-400 border-zinc-500/25",
    dotColor: "bg-zinc-500",
  },
};

export function getStatusLabel(status: ApplicationStatus): string {
  return STATUS_META[status]?.label ?? status;
}

export function getStatusDotClass(status: ApplicationStatus): string {
  return STATUS_META[status]?.dotColor ?? "bg-zinc-400";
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
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium tracking-[-0.01em] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${meta.classes} ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      }`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
