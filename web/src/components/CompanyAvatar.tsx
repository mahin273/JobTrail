const PALETTE = [
  "from-lime-400/20 to-emerald-500/10 text-[#B7F34A] border-[#B7F34A]/25",
  "from-sky-400/20 to-blue-500/10 text-sky-300 border-sky-400/25",
  "from-violet-400/20 to-purple-500/10 text-violet-300 border-violet-400/25",
  "from-amber-400/20 to-orange-500/10 text-amber-300 border-amber-400/25",
  "from-cyan-400/20 to-teal-500/10 text-cyan-300 border-cyan-400/25",
  "from-rose-400/20 to-pink-500/10 text-rose-300 border-rose-400/25",
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(name: string): string {
  const [first, second] = name.trim().split(/\s+/).filter(Boolean);
  if (!first) return "?";
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase();
}

export function CompanyAvatar({
  name,
  size = "md",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const palette = PALETTE[hashName(name) % PALETTE.length];
  const sizeClass =
    size === "sm"
      ? "h-6 w-6 rounded-md text-[10px]"
      : size === "lg"
        ? "h-11 w-11 rounded-xl text-sm"
        : "h-8 w-8 rounded-lg text-xs";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center border bg-gradient-to-br font-semibold tracking-tight select-none ${palette} ${sizeClass}`}
    >
      {getInitials(name)}
    </span>
  );
}
