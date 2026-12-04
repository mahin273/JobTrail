import type { AppNotification } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import { formatDateTime } from "../lib/dates.js";
import { Button } from "./ui/button.js";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover.js";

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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Notifications (${unread} unread)`}
          className="relative"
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
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-84">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
          <span className="text-xs font-semibold tracking-tight text-zinc-100">Notifications</span>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void markAllRead()}
              className="h-6 px-2 text-[11px] text-[#B7F34A]"
            >
              <CheckCheck className="h-3 w-3" />
              Mark all read
            </Button>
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
                    : "border-[#B7F34A]/35 bg-zinc-900/70 text-zinc-100"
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
      </PopoverContent>
    </Popover>
  );
}
