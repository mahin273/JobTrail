import { ACTIVE_STATUSES } from "@jobtrail/contracts";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Download,
  Globe,
  Kanban,
  Keyboard,
  Lock,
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

const FADE_UP = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const } },
};

const STAGGER_GRID = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};

const WORKFLOW_STEPS = [
  {
    id: "capture",
    label: "1. Capture",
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
    label: "2. Track",
    heading: "One pipeline across Board, Table, and Detail views",
    summary:
      "Move opportunities cleanly across six active stages or mark closed outcomes (Rejected, Withdrawn, Ghosted) with an immutable activity timeline.",
    highlights: [
      "URL-synced filters by status, priority, source, and tags",
      "Bulk archive, tag updates, and stage changes",
      "Stale application detection when an app goes quiet",
    ],
  },
  {
    id: "prepare",
    label: "3. Prepare",
    heading: "Interviews, deadlines, contacts, and resume versions together",
    summary:
      "Every application keeps its round-by-round schedule, prep & feedback notes, recruiter contacts, and linked resume/cover-letter version.",
    highlights: [
      "Timezone-aware interview scheduling on Month / Week / Agenda calendar",
      "Automatic -24h and -2h interview prep reminders",
      "Track which resume version yields higher interview conversion",
    ],
  },
  {
    id: "sync",
    label: "4. Sync",
    heading: "Timely nudges without checking a dashboard all day",
    summary:
      "Automatic follow-up reminders trigger in-app notifications, Telegram bot alerts (/today), and a tokenized read-only ICS calendar feed.",
    highlights: [
      "Single-command Telegram account linking and configurable daily digest hour",
      "Rotatable private .ics URL for Google Calendar or Apple Calendar",
      "Full JSON and CSV export whenever you want your raw data",
    ],
  },
] as const;

const CAPABILITIES = [
  {
    Icon: Kanban,
    title: "Kanban Board & URL-Synced Table",
    badge: "Pipeline",
    description:
      "Switch seamlessly between 6 active pipeline columns and a sortable, multi-filter table with instant status transitions and bulk edits.",
  },
  {
    Icon: CalendarDays,
    title: "Month, Week & Agenda Calendar",
    badge: "Schedule",
    description:
      "View every interview, application deadline, and open reminder on one timeline, or subscribe externally via your private .ics feed.",
  },
  {
    Icon: BellRing,
    title: "Automated Follow-up Engine",
    badge: "Reminders",
    description:
      "Applied applications schedule follow-ups automatically. Snooze, complete, or get notified in-app and via Telegram daily digests.",
  },
  {
    Icon: Globe,
    title: "Browser Extension & PWA Capture",
    badge: "Capture",
    description:
      "Clip job details from LinkedIn, Greenhouse, Lever, Workday, or Ashby directly into JobTrail with scoped personal access tokens.",
  },
  {
    Icon: BarChart3,
    title: "Conversion Funnel & Resume Stats",
    badge: "Analytics",
    description:
      "Inspect stage-to-stage conversion, source ROI, weekly application velocity, and response rates per resume document version.",
  },
  {
    Icon: Download,
    title: "CSV Import Undo & JSON Export",
    badge: "Portability",
    description:
      "Migrate existing job spreadsheets with column mapping and one-click batch undo, or export your entire workspace anytime.",
  },
] as const;

const SHORTCUTS = [
  { keys: ["n"], desc: "Quick add application from anywhere" },
  { keys: ["/"], desc: "Focus global search across companies, roles & notes" },
  { keys: ["g", "h"], desc: "Jump to Home dashboard" },
  { keys: ["g", "b"], desc: "Jump to Kanban Board" },
  { keys: ["g", "t"], desc: "Jump to Table view" },
  { keys: ["g", "c"], desc: "Jump to Calendar" },
  { keys: ["g", "a"], desc: "Jump to Analytics" },
  { keys: ["?"], desc: "Open keyboard shortcuts reference" },
] as const;

export function LandingPage() {
  const { user, isWaking, serverUnavailable, retryWake } = useAuth();
  const [previewTab, setPreviewTab] = useState<"pipeline" | "calendar" | "automation">("pipeline");
  const [activeWorkflow, setActiveWorkflow] = useState<string>("capture");

  const selectedWorkflow =
    WORKFLOW_STEPS.find((step) => step.id === activeWorkflow) ?? WORKFLOW_STEPS[0];

  return (
    <div className="jt-grid-bg relative min-h-screen bg-black text-zinc-100 selection:bg-zinc-100 selection:text-zinc-950">
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      {/* Floating fixed navigation bar */}
      <header className="pointer-events-none fixed inset-x-0 top-3 z-40 px-4 sm:px-6">
        <div className="pointer-events-auto mx-auto flex h-12 max-w-6xl items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/90 px-3.5 shadow-[0_12px_36px_-12px_rgba(0,0,0,0.9)] backdrop-blur-md">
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
            <a
              href="#features"
              className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
            >
              Workflow
            </a>
            <a
              href="#shortcuts"
              className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
            >
              Shortcuts
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <Button size="sm" asChild>
                <Link to="/">
                  Open workspace <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : (
              <Button size="sm" asChild>
                <Link to="/login">
                  <Lock className="h-3.5 w-3.5" />
                  Sign in
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-24 sm:px-6 sm:pt-28 space-y-20">
        {/* Hero */}
        <section className="space-y-10">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-3xl text-center space-y-5"
          >
            <Badge variant="outline" className="border-zinc-700 bg-zinc-950 px-3 py-1 text-xs">
              <Sparkles className="h-3 w-3 text-zinc-300" />
              Personal · Self-hostable · Keyboard-first
            </Badge>

            <h1 className="text-4xl font-semibold tracking-[-0.03em] text-[#FAFAFA] sm:text-5xl md:text-6xl">
              Track every application. Miss zero follow-ups.
            </h1>

            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              JobTrail replaces sprawling spreadsheets and scattered tabs with a fast, monochrome
              workspace for your job pipeline, interview schedule, follow-up reminders, resume
              versions, and analytics.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button size="lg" asChild>
                <Link to={user ? "/" : "/login"}>
                  {user ? "Go to dashboard" : "Sign in to workspace"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <a href="#workflow">Explore workflow</a>
              </Button>
            </div>
          </motion.div>

          {/* Interactive Architecture Preview */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="overflow-hidden border-zinc-800 bg-[#09090B] shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-black px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  <span className="ml-2 font-mono text-[11px] text-zinc-500">
                    jobtrail / workspace
                  </span>
                </div>

                <Tabs
                  value={previewTab}
                  onValueChange={(v) =>
                    setPreviewTab(v as "pipeline" | "calendar" | "automation")
                  }
                >
                  <TabsList>
                    <TabsTrigger value="pipeline">Pipeline stages</TabsTrigger>
                    <TabsTrigger value="calendar">Calendar &amp; ICS</TabsTrigger>
                    <TabsTrigger value="automation">Reminders &amp; Bot</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <CardContent className="p-5 sm:p-6">
                <AnimatePresence mode="wait">
                  {previewTab === "pipeline" && (
                    <motion.div
                      key="pipeline"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-semibold text-zinc-100">
                            6 active stages + 3 closed outcomes
                          </h2>
                          <p className="text-xs text-zinc-400">
                            Every transition appends an immutable event to the application timeline.
                          </p>
                        </div>
                        <Badge variant="secondary" className="font-mono">
                          Board + Table views
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                        {ACTIVE_STATUSES.map((stage, idx) => (
                          <div
                            key={stage}
                            className="rounded-lg border border-zinc-800 bg-black p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold capitalize text-zinc-100">
                                {stage}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500">
                                0{idx + 1}
                              </span>
                            </div>
                            <p className="text-[11px] leading-snug text-zinc-500">
                              {stage === "wishlist" && "Saved leads before applying"}
                              {stage === "applied" && "Triggers auto follow-up reminder"}
                              {stage === "screening" && "Recruiter & phone screen phase"}
                              {stage === "assessment" && "OA & take-home tracking"}
                              {stage === "interviewing" && "Round-by-round prep & links"}
                              {stage === "offer" && "Final evaluation & closure"}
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
                          Timezone-aware rounds
                        </div>
                        <p className="text-xs text-zinc-400">
                          Store IANA timezone, duration, video/phone/onsite mode, interviewer contact,
                          prep notes, and feedback per round.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <Badge variant="destructive">Deadlines</Badge>
                        <div className="text-sm font-medium text-zinc-100">
                          Month, Week &amp; Agenda
                        </div>
                        <p className="text-xs text-zinc-400">
                          Application submission deadlines and open follow-up reminders appear beside
                          interviews in one unified calendar grid.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <Badge variant="default">
                          <Rss className="h-3 w-3" /> ICS Feed
                        </Badge>
                        <div className="text-sm font-medium text-zinc-100">
                          Private tokenized URL
                        </div>
                        <p className="text-xs text-zinc-400">
                          Subscribe in Google or Apple Calendar without exposing private notes or job
                          descriptions. Rotate tokens anytime in Settings.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {previewTab === "automation" && (
                    <motion.div
                      key="automation"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="grid grid-cols-1 gap-4 md:grid-cols-3"
                    >
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <BellRing className="h-4 w-4 text-emerald-400" />
                          Auto-scheduled reminders
                        </div>
                        <p className="text-xs text-zinc-400">
                          Moving to Applied schedules a follow-up N days out; creating an interview
                          schedules -24h and -2h prep reminders automatically.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <Send className="h-4 w-4 text-sky-400" />
                          Telegram daily digest
                        </div>
                        <p className="text-xs text-zinc-400">
                          Link Telegram with a one-time code to receive scheduled alerts, quiet-app
                          stale nudges, and run /today on demand.
                        </p>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-black p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                          <ShieldCheck className="h-4 w-4 text-zinc-200" />
                          Atomic cron dispatching
                        </div>
                        <p className="text-xs text-zinc-400">
                          Concurrent workers lock due reminders atomically in PostgreSQL so alerts
                          never double-send across retries.
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </CardContent>
            </Card>
          </motion.div>
        </section>

        {/* Capabilities Bento Grid */}
        <section id="features" className="scroll-mt-20 space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-100">
              Everything required to run an organized search
            </h2>
            <p className="text-sm text-zinc-400">
              Built around speed, strict data ownership, and clean keyboard ergonomics.
            </p>
          </div>

          <motion.div
            variants={STAGGER_GRID}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.15 }}
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
          >
            {CAPABILITIES.map(({ Icon, title, badge, description }) => (
              <motion.div key={title} variants={FADE_UP}>
                <Card className="h-full transition-colors hover:border-zinc-700">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                        <Icon className="h-4 w-4" />
                      </span>
                      <Badge variant="secondary">{badge}</Badge>
                    </div>
                    <CardTitle className="pt-2 text-base">{title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-xs leading-relaxed text-zinc-400">
                      {description}
                    </CardDescription>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </section>

        {/* Interactive Workflow */}
        <section id="workflow" className="scroll-mt-20 space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-100">
              How JobTrail fits your daily cadence
            </h2>
            <p className="text-sm text-zinc-400">
              From saving a role to reviewing offer conversions without manual busywork.
            </p>
          </div>

          <Card>
            <CardContent className="p-5 sm:p-6 space-y-5">
              <Tabs value={activeWorkflow} onValueChange={setActiveWorkflow}>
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
                  key={selectedWorkflow.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="grid grid-cols-1 gap-6 md:grid-cols-[1.2fr_1fr]"
                >
                  <div className="space-y-2.5">
                    <h3 className="text-lg font-semibold text-zinc-100">
                      {selectedWorkflow.heading}
                    </h3>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      {selectedWorkflow.summary}
                    </p>
                  </div>
                  <ul className="space-y-2.5 rounded-lg border border-zinc-800 bg-black p-4">
                    {selectedWorkflow.highlights.map((item) => (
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

        {/* Keyboard Shortcuts */}
        <section id="shortcuts" className="scroll-mt-20">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
                  <Keyboard className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-base">Keyboard-first navigation</CardTitle>
                  <CardDescription className="text-xs">
                    Keep your hands on the keyboard from capture to review.
                  </CardDescription>
                </div>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to={user ? "/" : "/login"}>Try in app</Link>
              </Button>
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

        <Separator />

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-200">JobTrail</span>
            <span>·</span>
            <span>Personal job application &amp; interview workspace</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#features" className="hover:text-zinc-200">
              Features
            </a>
            <a href="#workflow" className="hover:text-zinc-200">
              Workflow
            </a>
            <Link to={user ? "/" : "/login"} className="text-zinc-200 hover:underline">
              {user ? "Workspace" : "Sign in"}
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
