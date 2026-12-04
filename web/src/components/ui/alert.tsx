import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils.js";

const alertVariants = cva(
  "relative w-full rounded-lg border px-4 py-3 text-xs flex items-center justify-between gap-3",
  {
    variants: {
      variant: {
        default: "border-zinc-800 bg-zinc-950 text-zinc-100",
        warning: "border-amber-500/35 bg-zinc-950 text-amber-200",
        destructive: "border-red-500/35 bg-red-950/30 text-red-200",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}
