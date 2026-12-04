export function PriorityDot({ priority }: { priority: number }) {
  const config =
    priority === 1
      ? {
          label: "P1",
          dot: "bg-[#B7F34A] shadow-[0_0_8px_rgba(183,243,74,0.8)]",
          pill: "border-[#B7F34A]/25 bg-[#B7F34A]/10 text-[#B7F34A]",
        }
      : priority === 3
        ? {
            label: "P3",
            dot: "bg-zinc-500",
            pill: "border-white/[0.06] bg-white/[0.03] text-[#71717A]",
          }
        : {
            label: "P2",
            dot: "bg-sky-400",
            pill: "border-white/[0.08] bg-white/[0.03] text-[#A1A1AA]",
          };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${config.pill}`}
      title={`Priority ${priority}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} aria-hidden="true" />
      {config.label}
    </span>
  );
}
