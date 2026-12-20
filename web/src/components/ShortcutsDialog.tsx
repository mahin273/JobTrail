import { Keyboard } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog.js";

const SHORTCUTS = [
  { keys: "⌘ K", desc: "Open command palette" },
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
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="border-b border-zinc-800 pb-3">
          <DialogTitle className="flex items-center gap-2 text-sm">
            <Keyboard className="h-4 w-4 text-zinc-100" />
            Keyboard shortcuts
          </DialogTitle>
        </DialogHeader>
        <dl className="mt-3 space-y-2.5 text-xs">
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
      </DialogContent>
    </Dialog>
  );
}
