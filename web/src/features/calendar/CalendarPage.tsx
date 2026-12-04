import type { Interview } from "@jobtrail/contracts";
import { useQuery } from "@tanstack/react-query";
import { Calendar as CalendarIcon, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useApplications } from "../../api/hooks.js";
import { formatDateTime, formatShortDate } from "../../lib/dates.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function CalendarPage() {
  const interviewsQuery = useQuery({
    queryKey: ["interviews"],
    queryFn: () => apiFetch<{ items: Interview[] }>("/api/v1/interviews"),
  });
  const appsQuery = useApplications({ archived: "exclude", limit: 200 });

  const interviews = interviewsQuery.data?.items ?? [];
  const deadlines = (appsQuery.data?.items ?? []).filter((a) => Boolean(a.deadline_on));

  type CalItem =
    | {
        key: string;
        ts: number;
        kind: "interview";
        title: string;
        subtitle: string;
        dateLabel: string;
        appId: string;
        link?: string;
        status: string;
      }
    | {
        key: string;
        ts: number;
        kind: "deadline";
        title: string;
        subtitle: string;
        dateLabel: string;
        appId: string;
      };

  const merged: CalItem[] = [
    ...interviews.map((iv) => ({
      key: `iv-${iv.id}`,
      ts: new Date(iv.scheduled_at).getTime(),
      kind: "interview" as const,
      title: `${iv.company_name ?? "Interview"} — ${iv.application_title ?? ""}`,
      subtitle: `Round ${iv.round_no} · ${iv.kind.replace(/_/g, " ")} (${iv.duration_min} min${iv.mode ? `, ${iv.mode}` : ""})`,
      dateLabel: formatDateTime(iv.scheduled_at, iv.timezone),
      appId: iv.application_id,
      link: iv.location_or_link,
      status: iv.status,
    })),
    ...deadlines.map((app) => ({
      key: `dl-${app.id}`,
      ts: new Date(`${app.deadline_on}T09:00:00Z`).getTime(),
      kind: "deadline" as const,
      title: `Deadline: ${app.company_name_snapshot} — ${app.title}`,
      subtitle: "Application deadline",
      dateLabel: formatShortDate(app.deadline_on),
      appId: app.id,
    })),
  ].sort((a, b) => a.ts - b.ts);

  return (
    <div className="w-full space-y-5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#B7F34A]/25 bg-[#B7F34A]/10 text-[#B7F34A]">
          <CalendarIcon className="h-4 w-4" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Calendar &amp; Interviews</h1>
          <p className="text-xs text-[#71717A]">Upcoming interviews and submission deadlines</p>
        </div>
      </div>

      {interviewsQuery.isLoading ? (
        <div className="jt-panel h-48 animate-pulse rounded-2xl" />
      ) : merged.length === 0 ? (
        <div className="jt-panel rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
          No upcoming interviews or deadlines. Open an application to schedule an interview.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {merged.map((item) => (
            <div
              key={item.key}
              className="jt-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      item.kind === "interview"
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {item.kind}
                  </span>
                  <Link
                    to={`/applications/${item.appId}`}
                    className="text-sm font-medium text-[#FAFAFA] hover:text-[#B7F34A]"
                  >
                    {item.title}
                  </Link>
                </div>
                <div className="mt-1 text-xs text-[#A1A1AA]">{item.subtitle}</div>
              </div>

              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="text-[#FAFAFA]">{item.dateLabel}</span>
                {item.kind === "interview" && item.link && isSafeHttpUrl(item.link) && (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#B7F34A] hover:underline"
                  >
                    Join <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
