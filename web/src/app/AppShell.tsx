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
  Plus,
  Search,
  Settings,
  Table2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { NotificationBell } from "../components/NotificationBell.js";
import { ShortcutsDialog } from "../components/ShortcutsDialog.js";
import { WakingBanner } from "../components/WakingBanner.js";
import { ApplicationFormModal } from "../features/applications/ApplicationFormModal.js";
import { useAuth } from "../features/auth/AuthProvider.js";
import { isTypingTarget } from "../lib/keyboard.js";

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
    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-[#B7F34A]">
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
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const gPressedAt = useRef<number>(0);
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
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
    <div className="min-h-screen bg-black text-[#FAFAFA] flex flex-col">
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      {/* Sticky Pure Black shadcn Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-800/80 bg-black/90 px-4 sm:px-6 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Toggle navigation"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-md p-1.5 text-[#A1A1AA] hover:bg-zinc-900 hover:text-[#FAFAFA] md:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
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
            <input
              ref={searchInputRef}
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search companies, roles, notes…"
              aria-label="Search applications"
              className="jt-input w-full rounded-md py-1.5 pl-9 pr-9 text-xs placeholder:text-zinc-500"
            />
            <kbd className="jt-kbd pointer-events-none absolute right-2.5 top-1.5 font-mono">/</kbd>
          </div>
        </form>

        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="jt-btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Add</span>
            <kbd className="hidden sm:inline rounded bg-black/15 px-1 font-mono text-[10px] font-medium">
              n
            </kbd>
          </motion.button>

          <NotificationBell />

          <button
            type="button"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
            className="hidden sm:inline-flex rounded-md border border-transparent p-2 text-zinc-400 transition-colors hover:border-zinc-800 hover:bg-zinc-900 hover:text-[#FAFAFA]"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <div className="hidden md:flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950 py-1 pl-1.5 pr-2.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-zinc-800 text-[10px] font-semibold text-[#FAFAFA]">
              {userInitial}
            </span>
            <span className="max-w-[120px] truncate text-xs font-medium text-zinc-200">
              {userLabel}
            </span>
          </div>

          <button
            type="button"
            aria-label="Sign out"
            onClick={() => void logout()}
            className="rounded-md border border-transparent p-2 text-zinc-400 transition-colors hover:border-zinc-800 hover:bg-zinc-900 hover:text-[#FAFAFA]"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar (fixed below header) */}
        <aside className="hidden md:flex sticky top-14 self-start h-[calc(100vh-3.5rem)] w-56 shrink-0 flex-col justify-between overflow-y-auto border-r border-zinc-800/80 bg-black px-3 py-4">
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
                            isActive ? "text-[#B7F34A]" : "text-zinc-500 group-hover:text-zinc-300"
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
              <span className="font-mono text-[10px] text-[#B7F34A]">
                {user?.timezone ?? "UTC"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-zinc-500">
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
                className="relative z-10 flex w-64 flex-col justify-between border-r border-zinc-800 bg-black p-3"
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
                                ? "border border-zinc-800 bg-zinc-900 text-[#B7F34A]"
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
        <main className="flex-1 min-w-0 px-4 py-5 sm:px-7 sm:py-6">{children}</main>
      </div>

      <ApplicationFormModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
