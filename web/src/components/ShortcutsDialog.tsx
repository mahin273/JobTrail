import { X } from "lucide-react";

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-[#27272A] bg-[#18181B] p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-title" className="text-base font-semibold text-[#FAFAFA]">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <dl className="mt-4 space-y-2.5 text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between">
              <dt className="text-[#A1A1AA]">{s.desc}</dt>
              <dd>
                <kbd className="rounded border border-[#27272A] bg-[#111114] px-2 py-0.5 font-mono text-xs text-[#FAFAFA]">
                  {s.keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
