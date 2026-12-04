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

const NAV_ITEMS = [
  { to: "/", label: "Home", Icon: Home, end: true },
  { to: "/board", label: "Board", Icon: Kanban },
  { to: "/applications", label: "Table", Icon: Table2 },
  { to: "/calendar", label: "Calendar", Icon: Calendar },
  { to: "/analytics", label: "Analytics", Icon: BarChart3 },
  { to: "/companies", label: "Companies", Icon: Building2 },
  { to: "/contacts", label: "Contacts", Icon: Users },
  { to: "/documents", label: "Documents", Icon: FileText },
  { to: "/import", label: "Import", Icon: Upload },
  { to: "/settings", label: "Settings", Icon: Settings },
];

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

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      {/* TopBar */}
      <header className="sticky top-0 z-30 flex h-13 items-center justify-between gap-3 border-b border-[#27272A] bg-[#111114] px-3 sm:px-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Toggle navigation"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA] md:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#B7F34A]" />
            <span>JobTrail</span>
          </NavLink>
        </div>

        <form onSubmit={onSearchSubmit} className="hidden sm:block flex-1 max-w-md">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#71717A]" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search applications (/)"
              aria-label="Search applications"
              className="w-full rounded-lg border border-[#27272A] bg-[#09090B] py-1.5 pl-8 pr-3 text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:border-[#B7F34A] focus:outline-none"
            />
          </div>
        </form>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B] hover:brightness-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
            <kbd className="hidden sm:inline rounded bg-black/15 px-1 text-[10px]">n</kbd>
          </button>

          <NotificationBell />

          <button
            type="button"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
            className="hidden sm:inline-flex rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <span className="hidden md:inline text-xs text-[#A1A1AA]">
            {user?.display_name || user?.email}
          </span>

          <button
            type="button"
            aria-label="Sign out"
            onClick={() => void logout()}
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex w-48 shrink-0 flex-col border-r border-[#27272A] bg-[#111114] p-3">
          <nav aria-label="Main navigation" className="space-y-1">
            {NAV_ITEMS.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#18181B] text-[#B7F34A]"
                      : "text-[#A1A1AA] hover:bg-[#18181B]/60 hover:text-[#FAFAFA]"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-10 w-56 bg-[#111114] border-r border-[#27272A] p-3">
              <nav aria-label="Mobile navigation" className="space-y-1">
                {NAV_ITEMS.map(({ to, label, Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? "bg-[#18181B] text-[#B7F34A]"
                          : "text-[#A1A1AA] hover:bg-[#18181B]/60 hover:text-[#FAFAFA]"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6">{children}</main>
      </div>

      <ApplicationFormModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
