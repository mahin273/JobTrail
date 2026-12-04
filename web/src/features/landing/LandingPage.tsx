import { ACTIVE_STATUSES } from "@jobtrail/contracts";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  Globe,
  Kanban,
  Keyboard,
  Lock,
  Minus,
  Rss,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { WakingBanner } from "../../components/WakingBanner.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Separator } from "../../components/ui/separator.js";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs.js";
import { useAuth } from "../auth/AuthProvider.js";

const EASE = [0.22, 1, 0.36, 1] as const;

const FADE_UP = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE } },
};

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};

const WORKFLOW_STEPS = [
  {
    id: "capture",
    label: "01 · Capture",
    heading: "Save a role in seconds without losing context",
    summary:
      "Press n anywhere inside the workspace, import a spreadsheet via CSV, or clip postings directly from Chrome with JSON-LD & job-board parsing.",
    highlights: [
      "Duplicate detection by normalized job URL or company + title",
      "Automatic company creation and full job description snapshot",
      "Works on mobile via PWA share target (/capture)",
    ],
  },
  {
    id: "track",
    label: "02 · Track",
    heading: "One pipeline across Board, Table, and Detail views",
    summary:
      "Move opportunities cleanly across six active stages or mark closed outcomes (Rejected, Withdrawn, Ghosted) with an immutable activity timeline.",
    highlights: [
      "URL-synced filters by status, priority, source, and tags",
      "Bulk archive, tag updates, and stage transitions",
      "Stale application detection when an app goes quiet",
    ],
  },
  {
    id: "prepare",
    label: "03 · Prepare",
    heading: "Interviews, deadlines, contacts, and resume versions together",
    summary:
      "Every application keeps its round-by-round schedule, prep & feedback notes, recruiter contacts, and linked resume or cover-letter version.",
    highlights: [
      "Timezone-aware interview scheduling on Month, Week & Agenda calendar",
      "Automatic -24h and -2h interview prep reminders",
      "Track which resume version yields higher interview conversion",
    ],
  },
  {
    id: "automate",
    label: "04 · Automate",
    heading: "Timely nudges without checking a dashboard all day",
    summary:
      "Automatic follow-up reminders trigger in-app notifications, Telegram bot alerts (/today), and a tokenized read-only ICS calendar feed.",
    highlights: [
      "Single-command Telegram account linking and configurable digest hour",
      "Rotatable private .ics URL for Google Calendar or Apple Calendar",
      "Full JSON and CSV export whenever you want your raw data",
    ],
  },
] as const;

const COMPARISON_ROWS = [
  {
    feature: "Automatic follow-up & interview reminders",
    spreadsheet: false,
    jobtrail: true,
  },
  {
    feature: "Immutable status history & round notes",
    spreadsheet: false,
    jobtrail: true,
  },
  {
    feature: "Month / Week / Agenda + private .ics feed",
    spreadsheet: false,
    jobtrail: true,
  },
  {
    feature: "Duplicate URL & role detection on capture",
    spreadsheet: false,
    jobtrail: true,
  },
  {
    feature: "Telegram daily digest & /today command",
    spreadsheet: false,
    jobtrail: true,
  },
  {
    feature: "Full CSV import undo & JSON portability",
    spreadsheet: false,
    jobtrail: true,
  },
] as const;

const SHORTCUTS = [
  { keys: ["n"], desc: "Quick add application" },
  { keys: ["/"], desc: "Global search" },
  { keys: ["g", "h"], desc: "Home dashboard" },
  { keys: ["g", "b"], desc: "Kanban board" },
  { keys: ["g", "t"], desc: "Table view" },
  { keys: ["g", "c"], desc: "Calendar view" },
  { keys: ["g", "a"], desc: "Analytics" },
  { keys: ["?"], desc: "Shortcuts help" },
] as const;

export function LandingPage() {
  const { user, isWaking, serverUnavailable, authMode, allowSignup, retryWake } = useAuth();
  const canSignUp = !user && (authMode === "neon" || allowSignup);
  const [previewTab, setPreviewTab] = useState<"board" | "calendar" | "reminders" | "analytics">(
    "board",
  );
  const [workflowTab, setWorkflowTab] = useState<string>("capture");

  const activeWorkflow =
    WORKFLOW_STEPS.find((step) => step.id === workflowTab) ?? WORKFLOW_STEPS[0];

  return (
    <div className="jt-grid-bg relative min-h-screen overflow-x-hidden bg-black text-zinc-100 selection:bg-zinc-100 selection:text-zinc-950">
      {/* Subtle radial spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(255,255,255,0.11),transparent)]"
      />

      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      {/* Floating Glass Navbar */}
      <header className="pointer-events-none fixed inset-x-0 top-3 z-40 px-4 sm:px-6">
        <div className="pointer-events-auto mx-auto flex h-12 max-w-6xl items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/90 px-3.5 shadow-[0_14px_40px_-14px_rgba(0,0,0,0.95)] backdrop-blur-md">
          <Link to={user ? "/" : "/welcome"} className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-50 text-zinc-950">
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
            <span className="text-sm font-semibold tracking-tight text-zinc-100">JobTrail</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {[
              { href: "#product", label: "Product" },
              { href: "#features", label: "Capabilities" },
              { href: "#workflow", label: "Workflow" },
              { href: "#shortcuts", label: "Shortcuts" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {canSignUp && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/login?mode=signup">Sign up</Link>
              </Button>
            )}
            <Button size="sm" asChild>
              <Link to={user ? "/" : "/login"}>
                {user ? (
                  <>
                    Open workspace <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Sign in
                  </>
                )}
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-24 pt-28 sm:px-6 sm:pt-32 space-y-24">
        {/* Hero */}
        <section className="space-y-12">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: EASE }}
            className="mx-auto max-w-3xl text-center space-y-6"
          >
            <Badge
              variant="outline"
              className="border-zinc-700/80 bg-zinc-950/90 px-3.5 py-1 text-xs text-zinc-300"
            >
              <Sparkles className="h-3 w-3 text-zinc-200" />
              Personal Career CRM · Self-Hosted &amp; Keyboard-First
            </Badge>

            <h1 className="bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-4xl font-semibold tracking-[-0.035em] text-transparent sm:text-5xl md:text-6xl">
              The operating system for a disciplined job search.
            </h1>

            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              Replace fragile spreadsheets with a unified workspace built for speed: pipeline Kanban
              &amp; table views, interview calendar with private ICS sync, automatic follow-ups,
              Telegram alerts, and resume conversion analytics.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button size="lg" asChild>
                <Link to={user ? "/" : canSignUp ? "/login?mode=signup" : "/login"}>
                  {user ? "Open workspace" : canSignUp ? "Create verified account" : "Sign in to workspace"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <a href="#features">Explore capabilities</a>
              </Button>
            </div>
          </motion.div>

          {/* Interactive Product Preview Shell */}
          <motion.div
            id="product"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.44, delay: 0.08, ease: EASE }}
            className="scroll-mt-24"
          >
            <div className="relative rounded-xl border border-zinc-800 bg-[#09090B] shadow-[0_28px_90px_-24px_rgba(0,0,0,0.95)]">
              {/* Top border beam accent */}
              <div
                aria-hidden="true"
                className="absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-zinc-300/60 to-transparent"
              />

              {/* App Chrome Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-black/90 px-4 py-3 rounded-t-xl">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-800 border border-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-800 border border-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-800 border border-zinc-700" />
                  <span className="ml-2 font-mono text-[11px] text-zinc-500">
                    app.jobtrail / {previewTab}
                  </span>
                </div>

                <Tabs
                  value={previewTab}
                  onValueChange={(v) =>
                    setPreviewTab(v as "board" | "calendar" | "reminders" | "analytics")
                  }
                >
                  <TabsList>
                    <TabsTrigger value="board">Pipeline</TabsTrigger>
                    <TabsTrigger value="calendar">Calendar</TabsTrigger>
                    <TabsTrigger value="reminders">Automation</TabsTrigger>
                    <TabsTrigger value="analytics">Analytics</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {/* Interactive Module Showcase */}
              <div className="p-5 sm:p-7">
                <AnimatePresence mode="wait">
                  {previewTab === "board" && (
                    <motion.div
                      key="board"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-zinc-100">
                            Structured pipeline across 6 active stages
                          </div>
                          <div className="text-xs text-zinc-400">
                            Closed roles archive cleanly to Rejected, Withdrawn, or Ghosted with
                            searchable outcomes.
                          </div>
                        </div>
                        <Badge variant="secondary" className="font-mono">
                          Board + URL-synced Table
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                        {ACTIVE_STATUSES.map((stage, idx) => (
                          <div
                            key={stage}
                            className="rounded-lg border border-zinc-800 bg-black p-3.5 space-y-2 transition-colors hover:border-zinc-700"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold capitalize text-zinc-100">
                                {stage}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500">
                                0{idx + 1}
                              </span>
                            </div>
                            <div className="h-px bg-zinc-900" />
                            <p className="text-[11px] leading-relaxed text-zinc-500">
                              {stage === "wishlist" && "Saved roles queued for tailored resumes."}
                              {stage === "applied" && "Auto-schedules follow-up N days out."}
                              {stage === "screening" && "Recruiter calls & initial screens."}
                              {stage === "assessment" && "OA links, take-homes & due dates."}
                              {stage === "interviewing" && "Multi-round schedule & prep notes."}
                              {stage === "offer" && "Final comp details & decision."}
                            </p>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {previewTab === "calendar" && (
                    <motion.div
                      key="calendar"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="grid grid-cols-1 gap-4 md:grid-cols-3"
                    >
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <Badge variant="warning">Interviews</Badge>
                        <div className="text-sm font-medium text-zinc-100">
                          Timezone-accurate rounds
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Save round number, kind, IANA timezone, duration, meeting URL, and
                          interviewer contact directly on each application.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <Badge variant="destructive">Deadlines</Badge>
                        <div className="text-sm font-medium text-zinc-100">
                          Month, Week &amp; Agenda
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Unified calendar grid combining interviews, submission deadlines, and open
                          reminders with quick Done and Snooze actions.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <Badge variant="default">
                          <Rss className="h-3 w-3" /> Private ICS
                        </Badge>
                        <div className="text-sm font-medium text-zinc-100">
                          Subscribe in Google Calendar
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Token-authenticated .ics feed exports schedules safely without leaking JD
                          text or notes. Rotate your token anytime.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {previewTab === "reminders" && (
                    <motion.div
                      key="reminders"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="grid grid-cols-1 gap-4 md:grid-cols-3"
                    >
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <BellRing className="h-4 w-4 text-emerald-400" />
                          Trigger rules
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Follow-ups auto-create after applying; interviews schedule -24h and -2h
                          alerts; quiet applications surface in Stale review.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <Send className="h-4 w-4 text-sky-400" />
                          Telegram integration
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Link your Telegram account in Settings to receive scheduled digests and
                          query /today from your phone.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <ShieldCheck className="h-4 w-4 text-zinc-200" />
                          Idempotent cron dispatch
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          PostgreSQL row locking ensures due notifications dispatch once across
                          concurrent cron executions.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {previewTab === "analytics" && (
                    <motion.div
                      key="analytics"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="grid grid-cols-1 gap-4 md:grid-cols-3"
                    >
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="text-sm font-medium text-zinc-100">Stage funnel</div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Measure exact drop-off from Applied through Screening, Assessment,
                          Interviewing, and Offer across custom time windows.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="text-sm font-medium text-zinc-100">Source attribution</div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Compare LinkedIn, referrals, company career sites, and job boards by
                          response and interview conversion rate.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="text-sm font-medium text-zinc-100">
                          Resume version tracking
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          Link resume versions to every role to see which CV iteration earns more
                          callbacks.
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Bento Capabilities Grid */}
        <section id="features" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-2">
            <Badge variant="secondary">Capabilities</Badge>
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">
              Built for focus, accuracy, and speed
            </h2>
            <p className="text-sm text-zinc-400">
              Every module is purpose-built for managing active job pipelines without clutter or
              vendor lock-in.
            </p>
          </div>

          <motion.div
            variants={STAGGER}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.15 }}
            className="grid grid-cols-1 gap-4 md:grid-cols-6"
          >
            <motion.div variants={FADE_UP} className="md:col-span-3">
              <Card className="h-full transition-colors hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                      <Kanban className="h-4 w-4" />
                    </span>
                    <Badge variant="secondary">Pipeline</Badge>
                  </div>
                  <CardTitle className="pt-2 text-base">
                    Kanban Board &amp; URL-Synced Table
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed text-zinc-400">
                    Switch cleanly between visual columns and a sortable table with shareable
                    filter URLs, priority indicators, tag filtering, and bulk status updates.
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div variants={FADE_UP} className="md:col-span-3">
              <Card className="h-full transition-colors hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                      <CalendarDays className="h-4 w-4" />
                    </span>
                    <Badge variant="secondary">Schedule</Badge>
                  </div>
                  <CardTitle className="pt-2 text-base">
                    Month, Week &amp; Agenda Calendar + ICS Sync
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed text-zinc-400">
                    See interviews, deadlines, and open reminders in one interactive calendar, or
                    subscribe from Google and Apple Calendar with a rotatable private feed URL.
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div variants={FADE_UP} className="md:col-span-2">
              <Card className="h-full transition-colors hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                    <BellRing className="h-4 w-4" />
                  </span>
                  <CardTitle className="pt-2 text-base">Automated Reminders</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed text-zinc-400">
                    Follow-ups, -24h/-2h interview prep nudges, and stale alerts delivered in-app
                    and via Telegram.
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div variants={FADE_UP} className="md:col-span-2">
              <Card className="h-full transition-colors hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                    <Globe className="h-4 w-4" />
                  </span>
                  <CardTitle className="pt-2 text-base">Extension &amp; PWA Capture</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed text-zinc-400">
                    One-click browser extension for LinkedIn, Greenhouse, Lever, Ashby, Workday, and
                    mobile PWA share capture.
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div variants={FADE_UP} className="md:col-span-2">
              <Card className="h-full transition-colors hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                    <Download className="h-4 w-4" />
                  </span>
                  <CardTitle className="pt-2 text-base">CSV Undo &amp; JSON Export</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed text-zinc-400">
                    Import legacy spreadsheets with column mapping and one-click batch rollback, or
                    export everything anytime.
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        </section>

        {/* Comparison Table */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <Badge variant="secondary">Why switch</Badge>
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-100">
              Designed to replace ad-hoc spreadsheets
            </h2>
          </div>

          <Card className="overflow-hidden">
            <div className="grid grid-cols-[1fr_110px_110px] border-b border-zinc-800 bg-black px-5 py-3 text-xs font-semibold uppercase tracking-wider text-zinc-400 sm:grid-cols-[1fr_140px_140px]">
              <div>Capability</div>
              <div className="text-center">Spreadsheet</div>
              <div className="text-center text-zinc-100">JobTrail</div>
            </div>
            <div className="divide-y divide-zinc-800/80">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.feature}
                  className="grid grid-cols-[1fr_110px_110px] items-center px-5 py-3.5 text-sm sm:grid-cols-[1fr_140px_140px]"
                >
                  <div className="text-xs sm:text-sm text-zinc-200">{row.feature}</div>
                  <div className="flex justify-center">
                    <Minus className="h-4 w-4 text-zinc-600" aria-label="Not included" />
                  </div>
                  <div className="flex justify-center">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                      <Check className="h-3.5 w-3.5" aria-label="Included" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* Interactive Workflow */}
        <section id="workflow" className="scroll-mt-24 space-y-6">
          <div className="max-w-2xl space-y-2">
            <Badge variant="secondary">Workflow</Badge>
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-100">
              From saving a role to closing an offer
            </h2>
          </div>

          <Card>
            <CardContent className="p-5 sm:p-6 space-y-5">
              <Tabs value={workflowTab} onValueChange={setWorkflowTab}>
                <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
                  {WORKFLOW_STEPS.map((step) => (
                    <TabsTrigger key={step.id} value={step.id}>
                      {step.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeWorkflow.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="grid grid-cols-1 gap-6 md:grid-cols-[1.2fr_1fr]"
                >
                  <div className="space-y-2.5">
                    <h3 className="text-lg font-semibold text-zinc-100">
                      {activeWorkflow.heading}
                    </h3>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      {activeWorkflow.summary}
                    </p>
                  </div>
                  <ul className="space-y-2.5 rounded-lg border border-zinc-800 bg-black p-4">
                    {activeWorkflow.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs text-zinc-300">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
            </CardContent>
          </Card>
        </section>

        {/* Keyboard-first Strip */}
        <section id="shortcuts" className="scroll-mt-24">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                  <Keyboard className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-base">Keyboard-first command layer</CardTitle>
                  <CardDescription className="text-xs">
                    Capture, search, and jump across views without touching the mouse.
                  </CardDescription>
                </div>
              </div>
              <Badge variant="outline" className="font-mono">
                <BarChart3 className="h-3 w-3" /> Zero-latency UI
              </Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {SHORTCUTS.map((sc) => (
                <div
                  key={sc.desc}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-black px-3 py-2.5"
                >
                  <span className="text-xs text-zinc-300">{sc.desc}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {sc.keys.map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* Closing CTA */}
        <section>
          <Card className="relative overflow-hidden border-zinc-800 bg-gradient-to-b from-zinc-950 to-black">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-16 top-0 h-px bg-gradient-to-r from-transparent via-zinc-400/50 to-transparent"
            />
            <CardContent className="flex flex-col items-center justify-between gap-6 p-8 text-center sm:flex-row sm:p-10 sm:text-left">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
                  Ready to run an organized job search?
                </h2>
                <p className="text-sm text-zinc-400">
                  Sign in to your JobTrail workspace with full data ownership and automated
                  reminders.
                </p>
              </div>
              <Button size="lg" asChild className="shrink-0">
                <Link to={user ? "/" : "/login"}>
                  {user ? "Open workspace" : "Sign in"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </section>

        <Separator />

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-200">JobTrail</span>
            <span>·</span>
            <span>Personal job application, interview &amp; reminder workspace</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#product" className="hover:text-zinc-200">
              Product
            </a>
            <a href="#features" className="hover:text-zinc-200">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-zinc-200">
              Workflow
            </a>
            <Link to={user ? "/" : "/login"} className="font-medium text-zinc-200 hover:underline">
              {user ? "Workspace" : "Sign in"}
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
