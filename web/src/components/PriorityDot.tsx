export function PriorityDot({ priority }: { priority: number }) {
  const config =
    priority === 1
      ? { label: "P1", dot: "bg-[#B7F34A]", text: "text-[#B7F34A]" }
      : priority === 3
        ? { label: "P3", dot: "bg-zinc-500", text: "text-[#A1A1AA]" }
        : { label: "P2", dot: "bg-sky-400", text: "text-[#A1A1AA]" };

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${config.text}`}
      title={`Priority ${priority}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} aria-hidden="true" />
      {config.label}
    </span>
  );
}
