import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils.js";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default: "border-zinc-800 bg-zinc-900 text-zinc-100",
        secondary: "border-zinc-800 bg-black text-zinc-400",
        accent: "border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#B7F34A]",
        destructive: "border-red-500/35 bg-red-500/10 text-red-300",
        warning: "border-amber-500/35 bg-amber-500/10 text-amber-300",
        outline: "border-zinc-800 bg-transparent text-zinc-300",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
