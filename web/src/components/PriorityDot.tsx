import { Badge } from "./ui/badge.js";

export function PriorityDot({ priority }: { priority: number }) {
  const config =
    priority === 1
      ? {
          label: "P1",
          dot: "bg-[#B7F34A]",
          variant: "accent" as const,
          cls: "",
        }
      : priority === 3
        ? {
            label: "P3",
            dot: "bg-zinc-500",
            variant: "secondary" as const,
            cls: "text-zinc-500",
          }
        : {
            label: "P2",
            dot: "bg-sky-400",
            variant: "secondary" as const,
            cls: "text-zinc-400",
          };

  return (
    <Badge variant={config.variant} className={`tabular-nums ${config.cls}`} title={`Priority ${priority}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} aria-hidden="true" />
      {config.label}
    </Badge>
  );
}
