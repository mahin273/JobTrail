import type { AppNotification } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import { formatDateTime } from "../lib/dates.js";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();

  const notifQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ items: AppNotification[]; unread_count: number }>("/api/v1/notifications"),
    staleTime: 30_000,
  });

  const unread = notifQuery.data?.unread_count ?? 0;
  const items = notifQuery.data?.items ?? [];

  const markRead = async (id: string) => {
    await apiFetch(`/api/v1/notifications/${id}/read`, { method: "POST" });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const markAllRead = async () => {
    await apiFetch("/api/v1/notifications/read-all", { method: "POST" });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications (${unread} unread)`}
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B7F34A] px-1 text-[10px] font-bold text-[#09090B] tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-40 w-80 rounded-xl border border-[#27272A] bg-[#18181B] p-3 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#27272A] pb-2">
            <span className="text-xs font-semibold text-[#FAFAFA]">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] text-[#B7F34A] hover:underline"
              >
                <CheckCheck className="h-3 w-3" />
                Mark all read
              </button>
            )}
          </div>

          <div className="mt-2 max-h-72 overflow-y-auto space-y-2">
            {items.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#A1A1AA]">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    n.read_at
                      ? "border-[#27272A] bg-[#111114] text-[#A1A1AA]"
                      : "border-[#B7F34A]/30 bg-[#111114] text-[#FAFAFA]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{n.title}</span>
                    {!n.read_at && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="shrink-0 text-[10px] text-[#B7F34A] hover:underline"
                      >
                        Read
                      </button>
                    )}
                  </div>
                  {n.body && <p className="mt-0.5 text-[11px] text-[#A1A1AA]">{n.body}</p>}
                  <div className="mt-1 flex items-center justify-between text-[10px] text-[#71717A] tabular-nums">
                    <span>{formatDateTime(n.created_at)}</span>
                    {n.application_id && (
                      <Link
                        to={`/applications/${n.application_id}`}
                        onClick={() => setOpen(false)}
                        className="text-[#B7F34A] hover:underline"
                      >
                        Open
                      </Link>
                    )}
                    {n.kind === "stale" && (
                      <Link
                        to="/applications?stale=true"
                        onClick={() => setOpen(false)}
                        className="text-[#B7F34A] hover:underline"
                      >
                        Review stale
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
