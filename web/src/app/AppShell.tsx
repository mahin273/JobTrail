import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Building2,
  Calendar,
  FileText,
  HelpCircle,
  Home,
  Kanban,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Table2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { CommandPalette } from "../components/CommandPalette.js";
import { NotificationBell } from "../components/NotificationBell.js";
import { ShortcutsDialog } from "../components/ShortcutsDialog.js";
import { WakingBanner } from "../components/WakingBanner.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Separator } from "../components/ui/separator.js";
import { ApplicationFormModal } from "../features/applications/ApplicationFormModal.js";
import { useAuth } from "../features/auth/AuthProvider.js";
import { isTypingTarget } from "../lib/keyboard.js";
import { applyTheme, getStoredTheme, type ThemeMode } from "../lib/theme.js";

const NAV_GROUPS = [
  {
    title: "Workspace",
    items: [
      { to: "/", label: "Home", Icon: Home, end: true },
      { to: "/board", label: "Board", Icon: Kanban },
      { to: "/applications", label: "Table", Icon: Table2 },
      { to: "/calendar", label: "Calendar", Icon: Calendar },
      { to: "/analytics", label: "Analytics", Icon: BarChart3 },
    ],
  },
  {
    title: "Directory",
    items: [
      { to: "/companies", label: "Companies", Icon: Building2 },
      { to: "/contacts", label: "Contacts", Icon: Users },
      { to: "/documents", label: "Documents", Icon: FileText },
    ],
  },
  {
    title: "Data & System",
    items: [
      { to: "/import", label: "Import", Icon: Upload },
      { to: "/settings", label: "Settings", Icon: Settings },
    ],
  },
];

function BrandMark() {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-100">
      <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
        <path
          d="M4 13.5L8.2 9.3L11 12.1L16 6.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 6.5H16V10"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isWaking, serverUnavailable, retryWake, logout } = useAuth();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [searchValue, setSearchValue] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const gPressedAt = useRef<number>(0);
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) {
        if (e.key === "Escape") {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      const now = Date.now();
      if (now - gPressedAt.current < 800) {
        gPressedAt.current = 0;
        if (e.key === "h") {
          e.preventDefault();
          navigate("/");
          return;
        }
        if (e.key === "b") {
          e.preventDefault();
          navigate("/board");
          return;
        }
        if (e.key === "t") {
          e.preventDefault();
          navigate("/applications");
          return;
        }
        if (e.key === "c") {
          e.preventDefault();
          navigate("/calendar");
          return;
        }
        if (e.key === "a") {
          e.preventDefault();
          navigate("/analytics");
          return;
        }
        if (e.key === "s") {
          e.preventDefault();
          navigate("/settings");
          return;
        }
      }

      if (e.key === "g") {
        gPressedAt.current = now;
        return;
      }
      if (e.key === "n") {
        e.preventDefault();
        setQuickAddOpen(true);
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate]);

  const onSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchValue.trim();
    navigate(q ? `/applications?q=${encodeURIComponent(q)}` : "/applications");
  };

  const userLabel = user?.display_name || user?.email || "Account";
  const userInitial = userLabel.slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-black text-[#FAFAFA]">
      <div className="fixed top-0 left-0 right-0 z-40">
        <WakingBanner
          isWaking={isWaking}
          serverUnavailable={serverUnavailable}
          onRetry={retryWake}
        />
      </div>

      {/* Fixed Floating Pure Black shadcn Header */}
      <header className="fixed top-3 left-3 right-3 sm:left-4 sm:right-4 z-30 flex h-13 items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/90 px-4 shadow-[0_8px_32px_rgba(0,0,0,0.85)] backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Toggle navigation"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="md:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <NavLink
            to="/"
            className="flex items-center gap-2.5 font-semibold tracking-[-0.02em] text-[#FAFAFA]"
          >
            <BrandMark />
            <span className="text-[15px]">JobTrail</span>
          </NavLink>
        </div>

        <form onSubmit={onSearchSubmit} className="hidden sm:block flex-1 max-w-md">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <Input
              ref={searchInputRef}
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search companies, roles, notes…"
              aria-label="Search applications"
              className="h-8 pl-9 pr-9 text-xs"
            />
            <kbd className="jt-kbd pointer-events-none absolute right-2.5 top-1.5 font-mono">/</kbd>
          </div>
        </form>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open command palette"
            onClick={() => setCommandOpen(true)}
            className="sm:hidden"
          >
            <Search className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCommandOpen(true)}
            className="hidden lg:inline-flex text-zinc-400"
            title="Command palette (⌘K)"
          >
            <span>Jump</span>
            <kbd className="jt-kbd font-mono">⌘K</kbd>
          </Button>
          <Button onClick={() => setQuickAddOpen(true)} size="default">
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Add</span>
            <kbd className="hidden sm:inline rounded bg-black/15 px-1 font-mono text-[10px] font-medium">
              n
            </kbd>
          </Button>

          <NotificationBell />

          <Button
            variant="ghost"
            size="icon"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => {
              const next: ThemeMode = theme === "dark" ? "light" : "dark";
              setTheme(next);
              applyTheme(next);
            }}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
            className="hidden sm:inline-flex"
          >
            <HelpCircle className="h-4 w-4" />
          </Button>

          <div className="hidden md:flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950 py-1 pl-1.5 pr-2.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-zinc-800 text-[10px] font-semibold text-[#FAFAFA]">
              {userInitial}
            </span>
            <span className="max-w-[120px] truncate text-xs font-medium text-zinc-200">
              {userLabel}
            </span>
          </div>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            onClick={() => void logout()}
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Floating Fixed Desktop Sidebar */}
      <aside className="hidden md:flex fixed top-[4.75rem] left-3 sm:left-4 bottom-3 z-20 w-56 flex-col justify-between overflow-y-auto rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-3 shadow-[0_12px_36px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <nav aria-label="Main navigation" className="space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                  {group.title}
                </div>
                {group.items.map(({ to, label, Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                        isActive ? "text-[#FAFAFA]" : "text-zinc-400 hover:bg-zinc-950 hover:text-zinc-100"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="sidebar-active-pill"
                            transition={{ type: "spring", stiffness: 450, damping: 35 }}
                            className="absolute inset-0 rounded-md border border-zinc-800 bg-zinc-900/90"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className={`relative z-10 h-4 w-4 shrink-0 transition-colors ${
                            isActive ? "text-zinc-50" : "text-zinc-500 group-hover:text-zinc-300"
                          }`}
                        />
                        <span className="relative z-10">{label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="rounded-md border border-zinc-800/90 bg-zinc-950 p-3 text-[11px] text-zinc-400">
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-200">Timezone</span>
              <span className="font-mono text-[10px] text-zinc-200">
                {user?.timezone ?? "UTC"}
              </span>
            </div>
            <Separator className="my-2" />
            <div className="flex items-center justify-between text-zinc-500">
              <span>Shortcuts</span>
              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                className="inline-flex items-center gap-1 hover:text-zinc-200"
              >
                Press <kbd className="jt-kbd font-mono">?</kbd>
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileNavOpen && (
            <div className="fixed inset-0 z-40 flex md:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="fixed inset-0 bg-black/80 backdrop-blur-xs"
                onClick={() => setMobileNavOpen(false)}
              />
              <motion.aside
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ type: "spring", stiffness: 400, damping: 36 }}
                className="relative z-10 m-3 flex w-64 flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3 shadow-2xl"
              >
                <nav aria-label="Mobile navigation" className="space-y-4">
                  {NAV_GROUPS.map((group) => (
                    <div key={group.title} className="space-y-1">
                      <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                        {group.title}
                      </div>
                      {group.items.map(({ to, label, Icon, end }) => (
                        <NavLink
                          key={to}
                          to={to}
                          end={end}
                          onClick={() => setMobileNavOpen(false)}
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                              isActive
                                ? "border border-zinc-800 bg-zinc-900 text-zinc-50"
                                : "text-zinc-400 hover:bg-zinc-950 hover:text-zinc-100"
                            }`
                          }
                        >
                          <Icon className="h-4 w-4" />
                          <span>{label}</span>
                        </NavLink>
                      ))}
                    </div>
                  ))}
                </nav>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content */}
        <main className="min-h-screen min-w-0 px-3 pt-[5rem] pb-8 sm:px-4 md:pl-[16.25rem]">
          {children}
        </main>

      <ApplicationFormModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
