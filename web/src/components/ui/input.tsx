import type { InputHTMLAttributes, Ref } from "react";
import { cn } from "../../lib/utils.js";

export function Input({
  className,
  type = "text",
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return (
    <input
      ref={ref}
      type={type}
      className={cn(
        "flex h-9 w-full rounded-md border border-zinc-800 bg-black px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-zinc-700 focus-visible:outline-none focus-visible:border-zinc-300 focus-visible:ring-1 focus-visible:ring-zinc-300/30 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
