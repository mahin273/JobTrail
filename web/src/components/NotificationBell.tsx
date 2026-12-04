import type { AppNotification } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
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
        className="relative rounded-md border border-transparent p-2 text-zinc-400 transition-colors hover:border-zinc-800 hover:bg-zinc-900 hover:text-[#FAFAFA]"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <motion.span
            initial={{ scale: 0.6 }}
            animate={{ scale: 1 }}
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B7F34A] px-1 text-[10px] font-bold text-black tabular-nums"
          >
            {unread > 99 ? "99+" : unread}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-11 z-40 w-84 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <span className="text-xs font-semibold tracking-tight text-[#FAFAFA]">
                Notifications
              </span>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#B7F34A] hover:bg-zinc-900"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="mt-2.5 max-h-72 overflow-y-auto space-y-2 pr-0.5">
              {items.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-400">
                  All clear — no notifications yet.
                </div>
              ) : (
                items.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-md border p-2.5 text-xs transition-colors ${
                      n.read_at
                        ? "border-zinc-800/70 bg-black text-zinc-400"
                        : "border-[#B7F34A]/35 bg-zinc-900/70 text-[#FAFAFA]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium leading-snug">{n.title}</span>
                      {!n.read_at && (
                        <button
                          type="button"
                          onClick={() => void markRead(n.id)}
                          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#B7F34A] hover:bg-zinc-800"
                        >
                          Read
                        </button>
                      )}
                    </div>
                    {n.body && <p className="mt-1 text-[11px] text-zinc-400">{n.body}</p>}
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-500 tabular-nums">
                      <span>{formatDateTime(n.created_at)}</span>
                      {n.application_id && (
                        <Link
                          to={`/applications/${n.application_id}`}
                          onClick={() => setOpen(false)}
                          className="font-medium text-[#B7F34A] hover:underline"
                        >
                          Open →
                        </Link>
                      )}
                      {n.kind === "stale" && (
                        <Link
                          to="/applications?stale=true"
                          onClick={() => setOpen(false)}
                          className="font-medium text-[#B7F34A] hover:underline"
                        >
                          Review stale →
                        </Link>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
