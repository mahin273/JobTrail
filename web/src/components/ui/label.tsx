import * as LabelPrimitive from "@radix-ui/react-label";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../../lib/utils.js";

export function Label({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & { ref?: Ref<HTMLLabelElement> }) {
  return (
    <LabelPrimitive.Root
      ref={ref}
      className={cn(
        "text-xs font-medium leading-none text-zinc-300 peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
        className,
      )}
      {...props}
    />
  );
}
