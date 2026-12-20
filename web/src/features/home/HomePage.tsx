import { ACTIVE_STATUSES, type AnalyticsSummary, type Interview, type Reminder } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BellRing,
  Briefcase,
  CalendarClock,
  Check,
  Clock,
  Plus,
  Send,
  Sparkles,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useApplications } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { getStatusDotClass, getStatusLabel, StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { Separator } from "../../components/ui/separator.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatDateTime, formatShortDate } from "../../lib/dates.js";
import { StaleTriageDialog } from "./StaleTriageDialog.js";

const ACTIVE_SET = new Set<string>(ACTIVE_STATUSES);

const KPI_CONTAINER = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.045,
    },
  },
};

const KPI_ITEM = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const } },
};

function parseMonthDay(iso: string): { month: string; day: string } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return { month: "---", day: "--" };
  return {
    month: dt.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
    day: String(dt.getDate()).padStart(2, "0"),
  };
}

export function HomePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [showNewReminder, setShowNewReminder] = useState(false);
  const [staleOpen, setStaleOpen] = useState(false);
  const [remTitle, setRemTitle] = useState("");
  const [remDue, setRemDue] = useState("");

  const appsQuery = useApplications({ limit: 200, archived: "exclude", sort: "-updated_at" });
  const overdueQuery = useQuery({
    queryKey: ["reminders", "overdue"],
    queryFn: () => apiFetch<{ items: Reminder[] }>("/api/v1/reminders?state=overdue"),
  });
  const todayQuery = useQuery({
    queryKey: ["reminders", "today"],
    queryFn: () => apiFetch<{ items: Reminder[] }>("/api/v1/reminders?state=today"),
  });
  const upcomingQuery = useQuery({
    queryKey: ["reminders", "upcoming"],
    queryFn: () => apiFetch<{ items: Reminder[] }>("/api/v1/reminders?state=upcoming"),
  });
  const recentDoneQuery = useQuery({
    queryKey: ["reminders", "recent_done"],
    queryFn: () => apiFetch<{ items: Reminder[] }>("/api/v1/reminders?state=recent_done"),
  });
  const interviewsQuery = useQuery({
    queryKey: ["interviews"],
    queryFn: () => apiFetch<{ items: Interview[] }>("/api/v1/interviews"),
  });
  const summaryQuery = useQuery({
    queryKey: ["analytics", "summary", "home-90d"],
    queryFn: () => apiFetch<AnalyticsSummary>("/api/v1/analytics/summary"),
  });

  const invalidateReminders = () => {
    void qc.invalidateQueries({ queryKey: ["reminders"] });
    void qc.invalidateQueries({ queryKey: ["applications"] });
  };

  const handleDone = async (id: string) => {
    await apiFetch(`/api/v1/reminders/${id}/done`, { method: "POST" });
    invalidateReminders();
    pushToast({ variant: "success", message: "Reminder completed" });
  };

  const handleDismiss = async (id: string) => {
    await apiFetch(`/api/v1/reminders/${id}/dismiss`, { method: "POST" });
    invalidateReminders();
    pushToast({ message: "Reminder dismissed" });
  };

  const handleSnooze = async (id: string, preset: "1d" | "3d") => {
    await apiFetch(`/api/v1/reminders/${id}/snooze`, {
      method: "POST",
      body: JSON.stringify({ preset }),
    });
    invalidateReminders();
    pushToast({ message: `Snoozed ${preset}` });
  };

  const handleCreateReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDue) return;
    await apiFetch("/api/v1/reminders", {
      method: "POST",
      body: JSON.stringify({
        title: remTitle.trim(),
        due_at: new Date(remDue).toISOString(),
        kind: "custom",
      }),
    });
    setRemTitle("");
    setRemDue("");
    setShowNewReminder(false);
    invalidateReminders();
    pushToast({ variant: "success", message: "Reminder created" });
  };

  const items = appsQuery.data?.items ?? [];
  const activeApps = items.filter((a) => ACTIVE_SET.has(a.status));
  const offerCount = items.filter((a) => a.status === "offer").length;
  const summary = summaryQuery.data;
  const applied90d = summary?.applied ?? items.filter((a) => a.status !== "wishlist").length;
  const responsePct =
    summary?.response_rate != null ? `${Math.round(summary.response_rate * 100)}%` : "—";
  const interviewPct =
    summary?.interview_rate != null ? `${Math.round(summary.interview_rate * 100)}%` : "—";

  const staleThresholdMs = (user?.stale_after_days ?? 21) * 24 * 60 * 60 * 1000;
  const staleApps = items.filter(
    (a) =>
      ["applied", "screening", "assessment", "interviewing"].includes(a.status) &&
      Date.now() - new Date(a.last_activity_at).getTime() > staleThresholdMs,
  );
  const staleCount = staleApps.length;

  const nowMs = Date.now();
  const upcomingInterviews = (interviewsQuery.data?.items ?? []).filter((iv) => {
    const t = new Date(iv.scheduled_at).getTime();
    return (
      (iv.status === "scheduled" || iv.status === "rescheduled") &&
      t >= nowMs &&
      t <= nowMs + 7 * 24 * 60 * 60 * 1000
    );
  });

  const stageCounts = ACTIVE_STATUSES.map((st) => ({
    status: st,
    count: activeApps.filter((a) => a.status === st).length,
  }));
  const totalActive = Math.max(activeApps.length, 1);

  const overdue = overdueQuery.data?.items ?? [];
  const today = todayQuery.data?.items ?? [];
  const upcoming = upcomingQuery.data?.items ?? [];
  const recentDone = recentDoneQuery.data?.items ?? [];

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="secondary" className="gap-1.5">
            <Sparkles className="h-3 w-3 text-zinc-200" />
            Daily briefing
          </Badge>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[#FAFAFA]">
            Welcome{user?.display_name ? `, ${user.display_name}` : ""}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Focus on high-signal follow-ups and upcoming interviews. Press{" "}
            <kbd className="jt-kbd font-mono text-[#FAFAFA]">n</kbd> to capture a role.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link to="/analytics">
              <TrendingUp className="h-3.5 w-3.5 text-zinc-400" />
              Analytics
            </Link>
          </Button>
          <Button variant="outline" asChild className="text-zinc-100">
            <Link to="/board">
              Open board
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {staleCount > 0 && (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
          <Alert variant="warning">
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>
                <strong>{staleCount}</strong> active application(s) untouched for{" "}
                {user?.stale_after_days ?? 21}+ days.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStaleOpen(true)}
                className="border-amber-500/30 text-amber-200"
              >
                Quick triage
              </Button>
              <Button variant="outline" size="sm" asChild className="border-amber-500/30 text-amber-300">
                <Link to="/applications?stale=true">View in table →</Link>
              </Button>
            </div>
          </Alert>
        </motion.div>
      )}

      {/* Staggered KPI Strip */}
      <motion.div
        variants={KPI_CONTAINER}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-3 sm:grid-cols-5"
      >
        <StatCard
          label="Active pipeline"
          value={activeApps.length}
          hint="In progress"
          icon={<Briefcase className="h-4 w-4 text-sky-400" />}
        />
        <StatCard
          label="Applied (90d)"
          value={applied90d}
          hint="Submitted roles"
          icon={<Send className="h-4 w-4 text-indigo-400" />}
        />
        <StatCard
          label="Response rate"
          value={responsePct}
          hint="First reply share"
          icon={<Activity className="h-4 w-4 text-cyan-400" />}
        />
        <StatCard
          label="Interview rate"
          value={interviewPct}
          hint="Reached interviews"
          icon={<CalendarClock className="h-4 w-4 text-amber-400" />}
        />
        <StatCard
          label="Offers"
          value={offerCount}
          hint={offerCount > 0 ? "Active offers" : "Keep pushing"}
          accent={offerCount > 0}
          icon={<Trophy className="h-4 w-4 text-emerald-400" />}
        />
      </motion.div>

      {/* Pipeline Distribution Strip */}
      {activeApps.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.08 }}
        >
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-zinc-400">
                  Active pipeline breakdown
                </h2>
                <span className="text-xs text-zinc-500 tabular-nums">
                  {activeApps.length} total active
                </span>
              </div>
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: "left" }}
                className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-black border border-zinc-800/80 p-0.5 gap-0.5"
              >
                {stageCounts.map(({ status, count }) =>
                  count > 0 ? (
                    <Link
                      key={status}
                      to={`/applications?status=${status}`}
                      title={`${getStatusLabel(status)}: ${count}`}
                      style={{ width: `${(count / totalActive) * 100}%` }}
                      className={`h-full rounded-full transition-opacity hover:opacity-80 ${getStatusDotClass(status)}`}
                    />
                  ) : null,
                )}
              </motion.div>
              <div className="mt-3 flex flex-wrap gap-2">
                {stageCounts.map(({ status, count }) => (
                  <Link key={status} to={`/applications?status=${status}`}>
                    <Badge variant="secondary" className="gap-1.5 hover:border-zinc-700 hover:text-zinc-100">
                      <span className={`h-2 w-2 rounded-full ${getStatusDotClass(status)}`} />
                      <span>{getStatusLabel(status)}</span>
                      <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                        {count}
                      </span>
                    </Badge>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Next Actions */}
        <Card className="lg:col-span-6">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-zinc-200" />
              Next actions
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowNewReminder((v) => !v)}
              className="text-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Reminder
            </Button>
          </CardHeader>

          <CardContent className="space-y-4">
            <AnimatePresence>
              {showNewReminder && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleCreateReminder}
                  className="flex flex-wrap gap-2 overflow-hidden rounded-md border border-zinc-800 bg-black p-2.5"
                >
                  <Input
                    required
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                    placeholder="Reminder title…"
                    className="h-8 flex-1 min-w-[160px] text-xs"
                  />
                  <Input
                    type="datetime-local"
                    required
                    value={remDue}
                    onChange={(e) => setRemDue(e.target.value)}
                    className="h-8 w-auto text-xs"
                  />
                  <Button type="submit" size="default">
                    Add
                  </Button>
                </motion.form>
              )}
            </AnimatePresence>

            {overdue.length === 0 && today.length === 0 && upcoming.length === 0 ? (
              <div className="rounded-md border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-400">
                All caught up — no pending reminders.
              </div>
            ) : (
              <div className="space-y-4">
                <ReminderGroup
                  label="Overdue"
                  items={overdue}
                  highlight="danger"
                  onDone={handleDone}
                  onSnooze={handleSnooze}
                  onDismiss={handleDismiss}
                />
                <ReminderGroup
                  label="Today"
                  items={today}
                  highlight="accent"
                  onDone={handleDone}
                  onSnooze={handleSnooze}
                  onDismiss={handleDismiss}
                />
                <ReminderGroup
                  label="Upcoming"
                  items={upcoming.slice(0, 5)}
                  onDone={handleDone}
                  onSnooze={handleSnooze}
                  onDismiss={handleDismiss}
                />
              </div>
            )}

            {recentDone.length > 0 && (
              <>
                <Separator />
                <div>
                  <div className="text-[11px] font-medium text-zinc-500">
                    Recently completed ({recentDone.length})
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-zinc-500">
                    {recentDone.slice(0, 3).map((r) => (
                      <li key={r.id} className="flex items-center gap-2 line-through">
                        <Check className="h-3 w-3 text-emerald-500/70" />
                        <span className="truncate">{r.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Right column: Upcoming interviews & Recent apps */}
        <div className="space-y-6 lg:col-span-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-amber-300" />
                Upcoming interviews (7d)
              </CardTitle>
              <Link to="/calendar" className="text-xs font-medium text-zinc-200 hover:text-white hover:underline">
                Calendar →
              </Link>
            </CardHeader>
            <CardContent>
              {upcomingInterviews.length === 0 ? (
                <div className="rounded-md border border-dashed border-zinc-800 py-5 text-center text-xs text-zinc-400">
                  No interviews scheduled in the next 7 days.
                </div>
              ) : (
                <ul className="space-y-2 text-xs">
                  {upcomingInterviews.map((iv) => {
                    const md = parseMonthDay(iv.scheduled_at);
                    return (
                      <li key={iv.id}>
                        <Link
                          to={`/applications/${iv.application_id}`}
                          className="jt-card flex items-center justify-between gap-3 rounded-md bg-black p-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded border border-zinc-800 bg-zinc-950 leading-none">
                              <span className="text-[9px] font-semibold text-amber-300">
                                {md.month}
                              </span>
                              <span className="mt-0.5 font-mono text-sm font-bold text-[#FAFAFA]">
                                {md.day}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#FAFAFA]">
                                {iv.company_name}
                              </div>
                              <div className="truncate text-[11px] text-zinc-400">
                                Round {iv.round_no} · {iv.kind.replace(/_/g, " ")}
                                {iv.mode ? ` · ${iv.mode}` : ""}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums">
                            {formatDateTime(iv.scheduled_at, iv.timezone)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle>Recent applications</CardTitle>
              <Link
                to="/applications"
                className="text-xs font-medium text-zinc-400 hover:text-[#FAFAFA]"
              >
                View all →
              </Link>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="rounded-md border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-400">
                  No applications yet — press <kbd className="jt-kbd font-mono">n</kbd> to add one.
                </div>
              ) : (
                <ul className="space-y-2">
                  {items.slice(0, 6).map((app) => (
                    <motion.li
                      key={app.id}
                      whileHover={{ x: 2 }}
                      transition={{ duration: 0.12 }}
                    >
                      <Link
                        to={`/applications/${app.id}`}
                        className="jt-card flex flex-wrap items-center justify-between gap-2 rounded-md bg-black px-3 py-2.5 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CompanyAvatar name={app.company_name_snapshot} size="md" />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[#FAFAFA]">
                              {app.company_name_snapshot}{" "}
                              <span className="font-normal text-zinc-400">— {app.title}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
                              <PriorityDot priority={app.priority} />
                              <span>Applied {formatShortDate(app.applied_on)}</span>
                            </div>
                          </div>
                        </div>
                        <StatusBadge status={app.status} compact />
                      </Link>
                    </motion.li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <StaleTriageDialog
        open={staleOpen}
        onClose={() => setStaleOpen(false)}
        staleApps={staleApps}
        staleDays={user?.stale_after_days ?? 21}
      />
    </div>
  );
}

function ReminderGroup({
  label,
  items,
  highlight,
  onDone,
  onSnooze,
  onDismiss,
}: {
  label: string;
  items: Reminder[];
  highlight?: "danger" | "accent";
  onDone: (id: string) => Promise<void>;
  onSnooze: (id: string, preset: "1d" | "3d") => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div
        className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] ${
          highlight === "danger"
            ? "text-red-400"
            : highlight === "accent"
              ? "text-zinc-100"
              : "text-zinc-400"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            highlight === "danger"
              ? "bg-red-400"
              : highlight === "accent"
                ? "bg-zinc-100"
                : "bg-sky-400"
          }`}
        />
        {label} ({items.length})
      </div>
      <ul className="space-y-1.5">
        <AnimatePresence initial={false}>
          {items.map((r) => (
            <motion.li
              key={r.id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.16 }}
              className="jt-card flex items-center justify-between gap-2 rounded-md bg-black px-3 py-2.5 text-xs"
            >
              <div className="min-w-0">
                {r.application_id ? (
                  <Link
                    to={`/applications/${r.application_id}`}
                    className="font-medium text-[#FAFAFA] hover:text-white hover:underline"
                  >
                    {r.title}
                  </Link>
                ) : (
                  <span className="font-medium text-[#FAFAFA]">{r.title}</span>
                )}
                <div className="mt-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                  {formatDateTime(r.due_at)}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  title="Mark done"
                  aria-label={`Complete ${r.title}`}
                  onClick={() => void onDone(r.id)}
                  className="h-7 w-7 text-emerald-400 hover:text-emerald-300"
                >
                  <Check className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Snooze 1 day"
                  aria-label={`Snooze ${r.title}`}
                  onClick={() => void onSnooze(r.id, "1d")}
                  className="h-7 w-7"
                >
                  <Clock className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Dismiss"
                  aria-label={`Dismiss ${r.title}`}
                  onClick={() => void onDismiss(r.id)}
                  className="h-7 w-7 hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
  accent = false,
}: {
  label: string;
  value: number | string;
  hint: string;
  icon: ReactNode;
  accent?: boolean;
}) {
  return (
    <motion.div variants={KPI_ITEM} whileHover={{ y: -2 }} transition={{ duration: 0.14 }}>
      <Card className={accent ? "border-emerald-500/40" : ""}>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">{label}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-black">
              {icon}
            </span>
          </div>
          <div
            className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${
              accent ? "text-emerald-400" : "text-[#FAFAFA]"
            }`}
          >
            {value}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">{hint}</div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
