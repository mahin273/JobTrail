import {
  ArrowRight,
  BarChart3,
  Building2,
  Calendar,
  FileText,
  Home,
  Kanban,
  Keyboard,
  Plus,
  Search,
  Settings,
  Table2,
  Upload,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApplications } from "../api/hooks.js";
import { StatusBadge } from "./StatusBadge.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog.js";
import { Input } from "./ui/input.js";

interface PaletteItem {
  id: string;
  group: "Actions" | "Navigate" | "Applications";
  label: string;
  hint?: string;
  keywords?: string;
  icon: typeof Search;
  onSelect: () => void;
  badgeStatus?: string;
}

export function CommandPalette({
  open,
  onClose,
  onOpenQuickAdd,
  onOpenShortcuts,
}: {
  open: boolean;
  onClose: () => void;
  onOpenQuickAdd: () => void;
  onOpenShortcuts: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const appsQuery = useApplications(
    { limit: 200, archived: "exclude", sort: "-updated_at" },
    open,
  );

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      const t = setTimeout(() => inputRef.current?.focus(), 10);
      return () => clearTimeout(t);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const go = (to: string) => () => {
      onClose();
      navigate(to);
    };

    const base: PaletteItem[] = [
      {
        id: "act-add",
        group: "Actions",
        label: "New application",
        hint: "n",
        keywords: "create quick add job",
        icon: Plus,
        onSelect: () => {
          onClose();
          onOpenQuickAdd();
        },
      },
      {
        id: "act-stale",
        group: "Actions",
        label: "Review stale applications",
        hint: "Table",
        keywords: "ghosted untouched quiet triage",
        icon: Table2,
        onSelect: go("/applications?stale=true"),
      },
      {
        id: "act-shortcuts",
        group: "Actions",
        label: "Keyboard shortcuts",
        hint: "?",
        keywords: "help keys",
        icon: Keyboard,
        onSelect: () => {
          onClose();
          onOpenShortcuts();
        },
      },
      {
        id: "nav-home",
        group: "Navigate",
        label: "Home",
        hint: "g h",
        icon: Home,
        onSelect: go("/"),
      },
      {
        id: "nav-board",
        group: "Navigate",
        label: "Pipeline Board",
        hint: "g b",
        icon: Kanban,
        onSelect: go("/board"),
      },
      {
        id: "nav-table",
        group: "Navigate",
        label: "Applications Table",
        hint: "g t",
        icon: Table2,
        onSelect: go("/applications"),
      },
      {
        id: "nav-calendar",
        group: "Navigate",
        label: "Calendar",
        hint: "g c",
        icon: Calendar,
        onSelect: go("/calendar"),
      },
      {
        id: "nav-analytics",
        group: "Navigate",
        label: "Analytics",
        hint: "g a",
        icon: BarChart3,
        onSelect: go("/analytics"),
      },
      {
        id: "nav-companies",
        group: "Navigate",
        label: "Companies",
        icon: Building2,
        onSelect: go("/companies"),
      },
      {
        id: "nav-contacts",
        group: "Navigate",
        label: "Contacts",
        icon: Users,
        onSelect: go("/contacts"),
      },
      {
        id: "nav-documents",
        group: "Navigate",
        label: "Documents",
        keywords: "resumes cover letters",
        icon: FileText,
        onSelect: go("/documents"),
      },
      {
        id: "nav-import",
        group: "Navigate",
        label: "Import / Export",
        icon: Upload,
        onSelect: go("/import"),
      },
      {
        id: "nav-settings",
        group: "Navigate",
        label: "Settings",
        hint: "g s",
        icon: Settings,
        onSelect: go("/settings"),
      },
    ];

    const appItems: PaletteItem[] = (appsQuery.data?.items ?? []).map((app) => ({
      id: `app-${app.id}`,
      group: "Applications",
      label: `${app.company_name_snapshot} — ${app.title}`,
      hint: app.location || app.source,
      keywords: `${app.company_name_snapshot} ${app.title} ${app.status} ${app.location} ${app.tags.map((t) => t.name).join(" ")}`,
      icon: ArrowRight,
      badgeStatus: app.status,
      onSelect: go(`/applications/${app.id}`),
    }));

    return [...base, ...appItems];
  }, [appsQuery.data?.items, navigate, onClose, onOpenQuickAdd, onOpenShortcuts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show actions, navigation, and 6 most recent applications by default
      const nonApps = allItems.filter((i) => i.group !== "Applications");
      const topApps = allItems.filter((i) => i.group === "Applications").slice(0, 6);
      return [...topApps, ...nonApps];
    }
    return allItems
      .filter((item) => {
        const hay = `${item.label} ${item.hint ?? ""} ${item.keywords ?? ""}`.toLowerCase();
        return q.split(/\s+/).every((part) => hay.includes(part));
      })
      .slice(0, 18);
  }, [allItems, query]);

  const safeIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Command palette</DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2 border-b border-zinc-800 px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === "Enter" && filtered[safeIndex]) {
                e.preventDefault();
                filtered[safeIndex].onSelect();
              }
            }}
            placeholder="Jump to an application, page, or action…"
            aria-label="Command palette search"
            className="h-8 border-0 bg-transparent px-0 text-sm focus-visible:ring-0 focus:shadow-none"
          />
          <kbd className="jt-kbd font-mono">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              No matching applications or commands.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === safeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                    active ? "bg-zinc-900 text-zinc-50" : "text-zinc-300 hover:bg-zinc-900/60"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {item.badgeStatus && (
                      <StatusBadge status={item.badgeStatus as never} />
                    )}
                    {item.hint && !item.badgeStatus && (
                      <kbd className="jt-kbd font-mono text-[10px]">{item.hint}</kbd>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
