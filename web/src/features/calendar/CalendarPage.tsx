import type { Interview, Reminder } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  Calendar as CalendarIcon,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Plus,
  Rss,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useApplications } from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs.js";
import { useAuth } from "../auth/AuthProvider.js";
import { formatShortDate, todayIsoLocal } from "../../lib/dates.js";
import { isSafeHttpUrl } from "../../lib/urls.js";
import { AddReminderDialog, ScheduleInterviewDialog } from "./CalendarDialogs.js";
import {
  addDays,
  addMonths,
  buildCalendarItems,
  type CalendarCategoryFilter,
  type CalendarItem,
  type CalendarViewMode,
  formatFullDayHeading,
  formatMonthHeading,
  formatWeekHeading,
  getMonthGridDays,
  getWeekDays,
  parseDayKey,
  toDayKey,
} from "./calendarUtils.js";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function chipClass(item: CalendarItem): string {
  if (item.kind === "interview") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20";
  }
  if (item.kind === "deadline") {
    return "border-red-500/35 bg-red-500/10 text-red-200 hover:bg-red-500/20";
  }
  if (item.isOverdue) {
    return "border-red-500/35 bg-red-500/10 text-red-200 hover:bg-red-500/20";
  }
  return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20";
}

function itemDotClass(item: CalendarItem): string {
  if (item.kind === "interview") return "bg-amber-400";
  if (item.kind === "deadline") return "bg-red-400";
  if (item.isOverdue) return "bg-red-400";
  return "bg-emerald-400";
}

export function CalendarPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const viewParam = searchParams.get("view");
  const view: CalendarViewMode =
    viewParam === "week" || viewParam === "agenda" ? viewParam : "month";

  const todayKey = useMemo(() => toDayKey(new Date(), user?.timezone), [user?.timezone]);
  const [anchorDay, setAnchorDay] = useState<string>(() => todayIsoLocal());
  const [selectedDay, setSelectedDay] = useState<string>(() => todayIsoLocal());
  const [category, setCategory] = useState<CalendarCategoryFilter>("all");
  const [interviewOpen, setInterviewOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);

  const interviewsQuery = useQuery({
    queryKey: ["interviews"],
    queryFn: () => apiFetch<{ items: Interview[] }>("/api/v1/interviews"),
  });
  const remindersQuery = useQuery({
    queryKey: ["reminders", "open"],
    queryFn: () => apiFetch<{ items: Reminder[] }>("/api/v1/reminders?state=open"),
  });
  const appsQuery = useApplications({ archived: "exclude", limit: 200 });

  const applications = appsQuery.data?.items ?? [];

  const allItems = useMemo(
    () =>
      buildCalendarItems({
        interviews: interviewsQuery.data?.items ?? [],
        applications,
        reminders: remindersQuery.data?.items ?? [],
        userTimeZone: user?.timezone,
      }),
    [interviewsQuery.data?.items, applications, remindersQuery.data?.items, user?.timezone],
  );

  const counts = useMemo(
    () => ({
      all: allItems.length,
      interview: allItems.filter((i) => i.kind === "interview").length,
      deadline: allItems.filter((i) => i.kind === "deadline").length,
      reminder: allItems.filter((i) => i.kind === "reminder").length,
    }),
    [allItems],
  );

  const filteredItems = useMemo(
    () => (category === "all" ? allItems : allItems.filter((item) => item.kind === category)),
    [allItems, category],
  );

  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.dayKey);
      if (list) list.push(item);
      else map.set(item.dayKey, [item]);
    }
    return map;
  }, [filteredItems]);

  const monthDays = useMemo(() => getMonthGridDays(anchorDay), [anchorDay]);
  const weekDays = useMemo(() => getWeekDays(anchorDay), [anchorDay]);
  const activeMonthIndex = parseDayKey(anchorDay).getMonth();
  const selectedDayItems = itemsByDay.get(selectedDay) ?? [];

  const agendaGroups = useMemo(() => {
    const groups: Array<{ dayKey: string; items: CalendarItem[] }> = [];
    for (const item of filteredItems) {
      const last = groups[groups.length - 1];
      if (last && last.dayKey === item.dayKey) {
        last.items.push(item);
      } else {
        groups.push({ dayKey: item.dayKey, items: [item] });
      }
    }
    return groups;
  }, [filteredItems]);

  const setView = (next: CalendarViewMode) => {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "month") nextParams.delete("view");
    else nextParams.set("view", next);
    setSearchParams(nextParams, { replace: true });
  };

  const handleNavigate = (direction: -1 | 0 | 1) => {
    if (direction === 0) {
      setAnchorDay(todayKey);
      setSelectedDay(todayKey);
      return;
    }
    const nextAnchor =
      view === "week" ? addDays(anchorDay, direction * 7) : addMonths(anchorDay, direction);
    setAnchorDay(nextAnchor);
    setSelectedDay(nextAnchor);
  };

  const handleSelectDay = (dayKey: string) => {
    setSelectedDay(dayKey);
    setAnchorDay(dayKey);
  };

  const handleDoneReminder = async (id: string) => {
    try {
      await apiFetch(`/api/v1/reminders/${id}/done`, { method: "POST" });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      pushToast({ variant: "success", message: "Reminder completed" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to complete reminder",
      });
    }
  };

  const handleSnoozeReminder = async (id: string) => {
    try {
      await apiFetch(`/api/v1/reminders/${id}/snooze`, {
        method: "POST",
        body: JSON.stringify({ preset: "1d" }),
      });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      pushToast({ message: "Snoozed 1 day" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to snooze reminder",
      });
    }
  };

  const isLoading =
    interviewsQuery.isLoading || remindersQuery.isLoading || appsQuery.isLoading;
  const queryError = interviewsQuery.error || remindersQuery.error || appsQuery.error;

  const headingLabel =
    view === "week"
      ? formatWeekHeading(anchorDay)
      : view === "agenda"
        ? "Chronological schedule"
        : formatMonthHeading(anchorDay);

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-100">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-zinc-100">Calendar</h1>
            <p className="text-xs text-zinc-500">
              Month, week, and agenda of interviews, deadlines, and open reminders
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/settings">
              <Rss className="h-3.5 w-3.5" />
              ICS feed
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setReminderOpen(true)}>
            <BellRing className="h-3.5 w-3.5" />
            Add reminder
          </Button>
          <Button size="sm" onClick={() => setInterviewOpen(true)}>
            <CalendarPlus className="h-3.5 w-3.5" />
            Schedule interview
          </Button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#09090B] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => handleNavigate(-1)}
              aria-label={view === "week" ? "Previous week" : "Previous month"}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleNavigate(0)}>
              Today
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => handleNavigate(1)}
              aria-label={view === "week" ? "Next week" : "Next month"}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <h2 className="ml-1 text-sm font-semibold tracking-tight text-zinc-100">
            {headingLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: "all", label: "All", count: counts.all },
                { id: "interview", label: "Interviews", count: counts.interview },
                { id: "deadline", label: "Deadlines", count: counts.deadline },
                { id: "reminder", label: "Reminders", count: counts.reminder },
              ] as const
            ).map((opt) => {
              const active = category === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-zinc-300 bg-zinc-50 text-zinc-950 font-semibold"
                      : "border-zinc-800 bg-black text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="font-mono text-[10px] opacity-75">{opt.count}</span>
                </button>
              );
            })}
          </div>

          <Tabs value={view} onValueChange={(v) => setView(v as CalendarViewMode)}>
            <TabsList>
              <TabsTrigger value="month">Month</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
              <TabsTrigger value="agenda">Agenda</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {queryError && (
        <Alert variant="destructive">
          Failed to load calendar items:{" "}
          {queryError instanceof Error ? queryError.message : "Unknown error"}
        </Alert>
      )}

      {isLoading ? (
        <div className="h-[460px] animate-pulse rounded-lg border border-zinc-800 bg-[#09090B]" />
      ) : (
        <AnimatePresence mode="wait">
          {view === "month" && (
            <motion.div
              key="month"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]"
            >
              {/* Month Grid */}
              <Card className="overflow-hidden">
                <div className="grid grid-cols-7 border-b border-zinc-800 bg-black">
                  {WEEKDAY_LABELS.map((day) => (
                    <div
                      key={day}
                      className="px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-500"
                    >
                      {day}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-zinc-800/80 border-zinc-800">
                  {monthDays.map((dayKey) => {
                    const dt = parseDayKey(dayKey);
                    const inMonth = dt.getMonth() === activeMonthIndex;
                    const isToday = dayKey === todayKey;
                    const isSelected = dayKey === selectedDay;
                    const dayItems = itemsByDay.get(dayKey) ?? [];

                    return (
                      <div
                        key={dayKey}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectDay(dayKey)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSelectDay(dayKey);
                          }
                        }}
                        className={`min-h-[104px] cursor-pointer p-1.5 text-left transition-colors ${
                          isSelected
                            ? "bg-zinc-900/90 ring-1 ring-inset ring-zinc-500"
                            : inMonth
                              ? "bg-[#09090B] hover:bg-zinc-900/50"
                              : "bg-black/70 text-zinc-600 hover:bg-zinc-950"
                        }`}
                      >
                        <div className="flex items-center justify-between px-0.5">
                          <span
                            className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 font-mono text-xs tabular-nums ${
                              isToday
                                ? "bg-zinc-50 text-zinc-950 font-semibold"
                                : inMonth
                                  ? "text-zinc-200"
                                  : "text-zinc-600"
                            }`}
                          >
                            {dt.getDate()}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="font-mono text-[10px] text-zinc-500">
                              {dayItems.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 space-y-1">
                          {dayItems.slice(0, 3).map((item) => (
                            <div
                              key={item.key}
                              title={`${item.timeLabel} · ${item.title}`}
                              className={`flex items-center gap-1.5 truncate rounded border px-1.5 py-0.5 text-[11px] ${chipClass(item)}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${itemDotClass(item)}`}
                              />
                              <span className="truncate">{item.title}</span>
                            </div>
                          ))}
                          {dayItems.length > 3 && (
                            <div className="px-1 text-[10px] font-medium text-zinc-400">
                              +{dayItems.length - 3} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* Selected Day Panel */}
              <Card className="h-fit">
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-sm">
                      {formatFullDayHeading(selectedDay, todayKey)}
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {selectedDayItems.length === 0
                        ? "Nothing scheduled"
                        : `${selectedDayItems.length} scheduled item${selectedDayItems.length === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setInterviewOpen(true)}
                    aria-label="Schedule interview on selected day"
                    title="Schedule interview on selected day"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {selectedDayItems.length === 0 ? (
                    <div className="rounded-md border border-dashed border-zinc-800 bg-black p-4 text-center">
                      <p className="text-xs text-zinc-400">No items on this day.</p>
                      <div className="mt-3 flex justify-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setInterviewOpen(true)}
                        >
                          Schedule interview
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setReminderOpen(true)}
                        >
                          Add reminder
                        </Button>
                      </div>
                    </div>
                  ) : (
                    selectedDayItems.map((item) => (
                      <CalendarEventCard
                        key={item.key}
                        item={item}
                        onDoneReminder={handleDoneReminder}
                        onSnoozeReminder={handleSnoozeReminder}
                      />
                    ))
                  )}
                </CardContent>
              </Card>
            </motion.div>
          )}

          {view === "week" && (
            <motion.div
              key="week"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7"
            >
              {weekDays.map((dayKey) => {
                const dt = parseDayKey(dayKey);
                const isToday = dayKey === todayKey;
                const dayItems = itemsByDay.get(dayKey) ?? [];

                return (
                  <Card
                    key={dayKey}
                    className={isToday ? "border-zinc-500" : "border-zinc-800"}
                  >
                    <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-zinc-800 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          {WEEKDAY_LABELS[dt.getDay()]}
                        </span>
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 font-mono text-xs ${
                            isToday
                              ? "bg-zinc-50 text-zinc-950 font-semibold"
                              : "text-zinc-200"
                          }`}
                        >
                          {formatShortDate(dayKey)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectDay(dayKey);
                          setInterviewOpen(true);
                        }}
                        aria-label={`Schedule on ${dayKey}`}
                        className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </CardHeader>
                    <CardContent className="space-y-2 p-2.5">
                      {dayItems.length === 0 ? (
                        <p className="py-4 text-center text-[11px] text-zinc-600">Free</p>
                      ) : (
                        dayItems.map((item) => (
                          <CalendarEventCard
                            key={item.key}
                            item={item}
                            compact
                            onDoneReminder={handleDoneReminder}
                            onSnoozeReminder={handleSnoozeReminder}
                          />
                        ))
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </motion.div>
          )}

          {view === "agenda" && (
            <motion.div
              key="agenda"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
            >
              {agendaGroups.length === 0 ? (
                <Card>
                  <CardContent className="p-10 text-center space-y-3">
                    <p className="text-sm text-zinc-400">
                      No upcoming interviews, deadlines, or reminders match the current filter.
                    </p>
                    <div className="flex justify-center gap-2">
                      <Button size="sm" onClick={() => setInterviewOpen(true)}>
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Schedule interview
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setReminderOpen(true)}>
                        <BellRing className="h-3.5 w-3.5" />
                        Add reminder
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                agendaGroups.map((group) => (
                  <Card key={group.dayKey}>
                    <CardHeader className="border-b border-zinc-800 px-4 py-2.5">
                      <CardTitle className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                        {formatFullDayHeading(group.dayKey, todayKey)}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-2.5 p-3 lg:grid-cols-2">
                      {group.items.map((item) => (
                        <CalendarEventCard
                          key={item.key}
                          item={item}
                          onDoneReminder={handleDoneReminder}
                          onSnoozeReminder={handleSnoozeReminder}
                        />
                      ))}
                    </CardContent>
                  </Card>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      <ScheduleInterviewDialog
        open={interviewOpen}
        onOpenChange={setInterviewOpen}
        applications={applications}
        defaultDateKey={selectedDay}
        userTimeZone={user?.timezone}
      />
      <AddReminderDialog
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        applications={applications}
        defaultDateKey={selectedDay}
      />
    </div>
  );
}

function CalendarEventCard({
  item,
  compact = false,
  onDoneReminder,
  onSnoozeReminder,
}: {
  item: CalendarItem;
  compact?: boolean;
  onDoneReminder: (id: string) => Promise<void>;
  onSnoozeReminder: (id: string) => Promise<void>;
}) {
  const badgeVariant =
    item.kind === "interview"
      ? "warning"
      : item.kind === "deadline" || item.isOverdue
        ? "destructive"
        : "default";

  return (
    <div className="rounded-md border border-zinc-800 bg-black p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={badgeVariant} className="uppercase text-[10px]">
              {item.kind === "reminder" && item.isOverdue ? "Overdue" : item.kind}
            </Badge>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              {item.timeLabel}
            </span>
          </div>
          {item.appId ? (
            <Link
              to={`/applications/${item.appId}`}
              className={`block font-medium text-zinc-100 hover:underline ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              {item.title}
            </Link>
          ) : (
            <div className={`font-medium text-zinc-100 ${compact ? "text-xs" : "text-sm"}`}>
              {item.title}
            </div>
          )}
          <div className="text-xs text-zinc-400">{item.subtitle}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {item.kind === "interview" && item.link && isSafeHttpUrl(item.link) && (
          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
            <a href={item.link} target="_blank" rel="noopener noreferrer">
              Join <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        )}

        {item.kind === "reminder" && (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => void onDoneReminder(item.id)}
            >
              <Check className="h-3 w-3 text-emerald-400" />
              Done
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => void onSnoozeReminder(item.id)}
            >
              <Clock className="h-3 w-3" />
              Snooze 1d
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
