import { ACTIVE_STATUSES } from "@jobtrail/contracts";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useApplications } from "../../api/hooks.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatShortDate } from "../../lib/dates.js";

const ACTIVE_SET = new Set<string>(ACTIVE_STATUSES);

export function HomePage() {
  const { user } = useAuth();
  const appsQuery = useApplications({ limit: 200, archived: "exclude", sort: "-updated_at" });

  const items = appsQuery.data?.items ?? [];
  const activeApps = items.filter((a) => ACTIVE_SET.has(a.status));
  const appliedCount = items.filter((a) => a.status === "applied").length;
  const interviewingCount = items.filter((a) => a.status === "interviewing").length;
  const offerCount = items.filter((a) => a.status === "offer").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Welcome{user?.display_name ? `, ${user.display_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          Pipeline overview and recent activity. Press{" "}
          <kbd className="rounded border border-[#27272A] bg-[#18181B] px-1.5 py-0.5 text-xs">
            n
          </kbd>{" "}
          to log a new application.
        </p>
      </div>

      {appsQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-20 animate-pulse rounded-xl border border-[#27272A] bg-[#111114]"
            />
          ))}
        </div>
      ) : appsQuery.isError ? (
        <div className="rounded-xl border border-red-500/30 bg-[#111114] p-4 text-sm text-red-200 flex items-center justify-between">
          <span>Failed to load applications.</span>
          <button
            type="button"
            onClick={() => void appsQuery.refetch()}
            className="rounded-lg border border-red-500/40 px-3 py-1 text-xs"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Active" value={activeApps.length} />
            <StatCard label="Applied" value={appliedCount} />
            <StatCard label="Interviewing" value={interviewingCount} />
            <StatCard label="Offers" value={offerCount} accent={offerCount > 0} />
          </div>

          <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4">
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
              <p className="mt-4 text-sm text-[#A1A1AA]">
                No applications yet — press <kbd className="rounded bg-[#18181B] px-1">n</kbd> to
                add one.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#27272A]">
                {items.slice(0, 8).map((app) => (
                  <li
                    key={app.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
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
                    <StatusBadge status={app.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: number;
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
