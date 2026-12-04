import { ACTIVE_STATUSES, type AnalyticsSummary, type Interview, type Reminder } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Clock, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useApplications } from "../../api/hooks.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatDateTime, formatShortDate } from "../../lib/dates.js";

const ACTIVE_SET = new Set<string>(ACTIVE_STATUSES);

export function HomePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [showNewReminder, setShowNewReminder] = useState(false);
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
  const staleCount = items.filter(
    (a) =>
      ["applied", "screening", "assessment", "interviewing"].includes(a.status) &&
      Date.now() - new Date(a.last_activity_at).getTime() > staleThresholdMs,
  ).length;

  const nowMs = Date.now();
  const upcomingInterviews = (interviewsQuery.data?.items ?? []).filter((iv) => {
    const t = new Date(iv.scheduled_at).getTime();
    return (
      (iv.status === "scheduled" || iv.status === "rescheduled") &&
      t >= nowMs &&
      t <= nowMs + 7 * 24 * 60 * 60 * 1000
    );
  });

  const overdue = overdueQuery.data?.items ?? [];
  const today = todayQuery.data?.items ?? [];
  const upcoming = upcomingQuery.data?.items ?? [];
  const recentDone = recentDoneQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Welcome{user?.display_name ? `, ${user.display_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          What needs your attention today. Press{" "}
          <kbd className="rounded border border-[#27272A] bg-[#18181B] px-1.5 py-0.5 text-xs">
            n
          </kbd>{" "}
          to add an application.
        </p>
      </div>

      {staleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
          <span>
            {staleCount} active application(s) have had no activity for {user?.stale_after_days ?? 21}+ days.
          </span>
          <Link to="/applications?stale=true" className="font-semibold text-[#B7F34A] hover:underline">
            Review stale →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatCard label="Active" value={activeApps.length} />
        <StatCard label="Applied (90d)" value={applied90d} />
        <StatCard label="Response" value={responsePct} />
        <StatCard label="Interview" value={interviewPct} />
        <StatCard label="Offers" value={offerCount} accent={offerCount > 0} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Next Actions */}
        <section className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Next actions</h2>
            <button
              type="button"
              onClick={() => setShowNewReminder((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-[#B7F34A] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Reminder
            </button>
          </div>

          {showNewReminder && (
            <form onSubmit={handleCreateReminder} className="flex flex-wrap gap-2 border-b border-[#27272A] pb-3">
              <input
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Reminder title…"
                className="flex-1 min-w-[160px] rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs"
              />
              <input
                type="datetime-local"
                required
                value={remDue}
                onChange={(e) => setRemDue(e.target.value)}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-1 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#B7F34A] px-2.5 py-1 text-xs font-semibold text-[#09090B]"
              >
                Add
              </button>
            </form>
          )}

          {overdue.length === 0 && today.length === 0 && upcoming.length === 0 ? (
            <p className="text-xs text-[#A1A1AA]">All caught up — no pending reminders.</p>
          ) : (
            <div className="space-y-3">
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
            <div className="border-t border-[#27272A] pt-2">
              <div className="text-[11px] font-medium text-[#71717A]">
                Recently completed ({recentDone.length})
              </div>
              <ul className="mt-1 space-y-1 text-xs text-[#A1A1AA]">
                {recentDone.slice(0, 3).map((r) => (
                  <li key={r.id} className="line-through">
                    {r.title}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Upcoming interviews & Recent apps */}
        <div className="space-y-4">
          <section className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Upcoming interviews (7d)</h2>
              <Link to="/calendar" className="text-xs text-[#B7F34A] hover:underline">
                Calendar →
              </Link>
            </div>
            {upcomingInterviews.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No interviews in the next 7 days.</p>
            ) : (
              <ul className="divide-y divide-[#27272A] text-xs">
                {upcomingInterviews.map((iv) => (
                  <li key={iv.id} className="flex items-center justify-between py-2">
                    <Link
                      to={`/applications/${iv.application_id}`}
                      className="font-medium text-[#FAFAFA] hover:text-[#B7F34A]"
                    >
                      {iv.company_name} — {iv.kind.replace(/_/g, " ")}
                    </Link>
                    <span className="text-[#A1A1AA] tabular-nums">
                      {formatDateTime(iv.scheduled_at, iv.timezone)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[#27272A] bg-[#111114] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent applications</h2>
              <Link
                to="/board"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#B7F34A] hover:underline"
              >
                Open board <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {items.length === 0 ? (
              <p className="mt-3 text-xs text-[#A1A1AA]">
                No applications yet — press <kbd className="rounded bg-[#18181B] px-1">n</kbd> to
                add one.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[#27272A]">
                {items.slice(0, 6).map((app) => (
                  <li
                    key={app.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/applications/${app.id}`}
                        className="font-medium text-[#FAFAFA] hover:text-[#B7F34A]"
                      >
                        {app.company_name_snapshot} — {app.title}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-[#A1A1AA] tabular-nums">
                        <PriorityDot priority={app.priority} />
                        <span>Applied {formatShortDate(app.applied_on)}</span>
                      </div>
                    </div>
                    <StatusBadge status={app.status} compact />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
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
        className={`text-[11px] font-semibold uppercase tracking-wider ${
          highlight === "danger"
            ? "text-red-400"
            : highlight === "accent"
              ? "text-[#B7F34A]"
              : "text-[#A1A1AA]"
        }`}
      >
        {label} ({items.length})
      </div>
      <ul className="space-y-1.5">
        {items.map((r) => (
          <li
            key={r.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-2 text-xs"
          >
            <div className="min-w-0">
              {r.application_id ? (
                <Link
                  to={`/applications/${r.application_id}`}
                  className="font-medium text-[#FAFAFA] hover:text-[#B7F34A]"
                >
                  {r.title}
                </Link>
              ) : (
                <span className="font-medium text-[#FAFAFA]">{r.title}</span>
              )}
              <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                {formatDateTime(r.due_at)}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="Mark done"
                aria-label={`Complete ${r.title}`}
                onClick={() => void onDone(r.id)}
                className="rounded p-1 text-emerald-400 hover:bg-[#27272A]"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Snooze 1 day"
                aria-label={`Snooze ${r.title}`}
                onClick={() => void onSnooze(r.id, "1d")}
                className="rounded p-1 text-[#A1A1AA] hover:bg-[#27272A] hover:text-[#FAFAFA]"
              >
                <Clock className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Dismiss"
                aria-label={`Dismiss ${r.title}`}
                onClick={() => void onDismiss(r.id)}
                className="rounded p-1 text-[#A1A1AA] hover:bg-[#27272A] hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4">
      <div className="text-xs font-medium text-[#A1A1AA]">{label}</div>
      <div
        className={`mt-1 text-2xl font-semibold tabular-nums ${
          accent ? "text-[#B7F34A]" : "text-[#FAFAFA]"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
