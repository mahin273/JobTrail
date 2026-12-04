import { Keyboard, X } from "lucide-react";

const SHORTCUTS = [
  { keys: "n", desc: "New application" },
  { keys: "/", desc: "Focus search" },
  { keys: "g h", desc: "Go to Home" },
  { keys: "g b", desc: "Go to Board" },
  { keys: "g t", desc: "Go to Table" },
  { keys: "g c", desc: "Go to Calendar" },
  { keys: "g a", desc: "Go to Analytics" },
  { keys: "g s", desc: "Go to Settings" },
  { keys: "?", desc: "Toggle this help" },
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#141418]/95 p-5 backdrop-blur-xl shadow-[0_24px_60px_-12px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#B7F34A]/10 text-[#B7F34A]">
              <Keyboard className="h-4 w-4" />
            </span>
            <h2 id="shortcuts-title" className="text-sm font-semibold text-[#FAFAFA]">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <dl className="mt-4 space-y-2.5 text-xs">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between py-0.5">
              <dt className="text-[#A1A1AA]">{s.desc}</dt>
              <dd className="flex items-center gap-1">
                {s.keys.split(" ").map((part) => (
                  <kbd
                    key={part}
                    className="jt-kbd min-w-[24px] px-2 py-0.5 font-mono text-[11px] text-[#FAFAFA]"
                  >
                    {part}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
