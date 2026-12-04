import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../../lib/utils.js";

export function Checkbox({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      className={cn(
        "peer flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-zinc-700 bg-black text-black transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-300 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-[#B7F34A] data-[state=checked]:bg-[#B7F34A]",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        <Check className="h-3 w-3 stroke-[3]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
