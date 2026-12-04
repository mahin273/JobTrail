import { motion } from "framer-motion";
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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#B7F34A]" />
            <h2 id="shortcuts-title" className="text-sm font-semibold text-[#FAFAFA]">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <dl className="mt-4 space-y-2.5 text-xs">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between py-0.5">
              <dt className="text-zinc-400">{s.desc}</dt>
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
      </motion.div>
    </motion.div>
  );
}
