import { zodResolver } from "@hookform/resolvers/zod";
import {
  ApplicationStatusSchema,
  EmploymentTypeSchema,
  SalaryPeriodSchema,
  WorkModeSchema,
} from "@jobtrail/contracts";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ApiClientError } from "../../api/client.js";
import {
  useCompanies,
  useCreateApplication,
  useDuplicatesCheck,
} from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { todayIsoLocal } from "../../lib/dates.js";

const QuickAddSchema = z.object({
  company: z.string().trim().min(1, "Company is required").max(200),
  title: z.string().trim().min(1, "Job title is required").max(200),
  status: ApplicationStatusSchema,
  source: z.string().trim().min(1).max(40),
  job_url: z.string().trim().max(2048),
  applied_on: z.string().optional(),
  location: z.string().trim().max(200),
  work_mode: WorkModeSchema.or(z.literal("")),
  employment_type: EmploymentTypeSchema.or(z.literal("")),
  salary_min: z.string(),
  salary_max: z.string(),
  salary_currency: z.string().trim().max(3),
  salary_period: SalaryPeriodSchema.or(z.literal("")),
  priority: z.enum(["1", "2", "3"]),
  deadline_on: z.string().optional(),
  job_description: z.string().max(60000),
  tags: z.string().max(300),
});

type QuickAddValues = z.infer<typeof QuickAddSchema>;

export function ApplicationFormModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [showMore, setShowMore] = useState(false);
  const [addAnother, setAddAnother] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState<{
    job_url?: string;
    company?: string;
    title?: string;
  }>({});

  const { pushToast } = useToast();
  const createApp = useCreateApplication();
  const companiesQuery = useCompanies();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<QuickAddValues>({
    resolver: zodResolver(QuickAddSchema),
    defaultValues: {
      company: "",
      title: "",
      status: "applied",
      source: "linkedin",
      job_url: "",
      applied_on: todayIsoLocal(),
      location: "",
      work_mode: "",
      employment_type: "",
      salary_min: "",
      salary_max: "",
      salary_currency: "",
      salary_period: "",
      priority: "2",
      deadline_on: "",
      job_description: "",
      tags: "",
    },
  });

  const watchedUrl = watch("job_url");
  const watchedCompany = watch("company");
  const watchedTitle = watch("title");

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setDebouncedQuery({
        job_url: watchedUrl || undefined,
        company: watchedCompany || undefined,
        title: watchedTitle || undefined,
      });
    }, 350);
    return () => clearTimeout(t);
  }, [open, watchedUrl, watchedCompany, watchedTitle]);

  useEffect(() => {
    if (open) {
      setFocus("company");
    }
  }, [open, setFocus]);

  const dupQuery = useDuplicatesCheck(debouncedQuery);

  if (!open) return null;

  const onSubmit = async (values: QuickAddValues) => {
    const payload: Record<string, unknown> = {
      company: values.company,
      title: values.title,
      status: values.status,
      source: values.source || "other",
      job_url: values.job_url,
      location: values.location,
      priority: Number(values.priority) || 2,
      job_description: values.job_description,
    };

    if (values.applied_on) payload.applied_on = values.applied_on;
    if (values.deadline_on) payload.deadline_on = values.deadline_on;
    if (values.work_mode) payload.work_mode = values.work_mode;
    if (values.employment_type) payload.employment_type = values.employment_type;
    if (values.salary_min) payload.salary_min = Number(values.salary_min);
    if (values.salary_max) payload.salary_max = Number(values.salary_max);
    if (values.salary_currency) payload.salary_currency = values.salary_currency.toUpperCase();
    if (values.salary_period) payload.salary_period = values.salary_period;
    if (values.tags.trim()) {
      payload.tags = values.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    }

    try {
      const created = await createApp.mutateAsync(payload);
      pushToast({
        variant: "success",
        message: `Added ${created.company.name} — ${created.title}`,
      });
      if (addAnother) {
        reset({
          company: "",
          title: "",
          status: values.status,
          source: values.source,
          job_url: "",
          applied_on: todayIsoLocal(),
          location: "",
          work_mode: "",
          employment_type: "",
          salary_min: "",
          salary_max: "",
          salary_currency: "",
          salary_period: "",
          priority: "2",
          deadline_on: "",
          job_description: "",
          tags: "",
        });
        setFocus("company");
      } else {
        reset();
        onClose();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.fields) {
        let firstField: keyof QuickAddValues | null = null;
        for (const [k, msg] of Object.entries(err.fields)) {
          if (k in values) {
            const fieldKey = k as keyof QuickAddValues;
            setError(fieldKey, { message: msg });
            if (!firstField) firstField = fieldKey;
          }
        }
        if (firstField) setFocus(firstField);
      } else {
        pushToast({
          variant: "error",
          message: err instanceof Error ? err.message : "Failed to save application",
        });
      }
    }
  };

  const matches = dupQuery.data?.matches ?? [];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14 }}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 p-4 pt-12 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-xl rounded-lg border border-zinc-800 bg-zinc-950 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
          <h2 id="quick-add-title" className="text-base font-semibold tracking-tight text-[#FAFAFA]">
            Add application
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {matches.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <p className="font-medium">You already track a similar role (saving anyway is allowed):</p>
                {matches.map((m) => (
                  <div key={m.id} className="flex items-center gap-2">
                    <span>
                      {m.company} — {m.title}
                      {m.applied_on ? ` (${m.applied_on})` : ""}
                    </span>
                    <Link
                      to={`/applications/${m.id}`}
                      onClick={onClose}
                      className="text-[#B7F34A] underline"
                    >
                      Open it
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qa-company" className="block text-xs font-medium text-[#A1A1AA]">
                Company *
              </label>
              <input
                id="qa-company"
                list="company-suggestions"
                aria-describedby={errors.company ? "qa-company-err" : undefined}
                {...register("company")}
                placeholder="Acme Systems"
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              />
              <datalist id="company-suggestions">
                {(companiesQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
              {errors.company && (
                <p id="qa-company-err" className="mt-1 text-xs text-red-400">
                  {errors.company.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="qa-title" className="block text-xs font-medium text-[#A1A1AA]">
                Role title *
              </label>
              <input
                id="qa-title"
                aria-describedby={errors.title ? "qa-title-err" : undefined}
                {...register("title")}
                placeholder="Junior Backend Engineer"
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              />
              {errors.title && (
                <p id="qa-title-err" className="mt-1 text-xs text-red-400">
                  {errors.title.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="qa-status" className="block text-xs font-medium text-[#A1A1AA]">
                Status
              </label>
              <select
                id="qa-status"
                {...register("status")}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              >
                {ApplicationStatusSchema.options.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qa-source" className="block text-xs font-medium text-[#A1A1AA]">
                Source
              </label>
              <select
                id="qa-source"
                {...register("source")}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              >
                <option value="linkedin">LinkedIn</option>
                <option value="company_site">Company site</option>
                <option value="referral">Referral</option>
                <option value="indeed">Indeed</option>
                <option value="bdjobs">BDJobs</option>
                <option value="glassdoor">Glassdoor</option>
                <option value="email">Email</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="qa-applied" className="block text-xs font-medium text-[#A1A1AA]">
                Applied date
              </label>
              <input
                id="qa-applied"
                type="date"
                {...register("applied_on")}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA] tabular-nums focus:border-[#B7F34A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="qa-url" className="block text-xs font-medium text-[#A1A1AA]">
              Job URL
            </label>
            <input
              id="qa-url"
              type="url"
              aria-describedby={errors.job_url ? "qa-url-err" : undefined}
              {...register("job_url")}
              placeholder="https://..."
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
            />
            {errors.job_url && (
              <p id="qa-url-err" className="mt-1 text-xs text-red-400">
                {errors.job_url.message}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            More details
          </button>

          {showMore && (
            <div className="space-y-3 border-t border-[#27272A] pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="qa-location" className="block text-xs font-medium text-[#A1A1AA]">
                    Location
                  </label>
                  <input
                    id="qa-location"
                    {...register("location")}
                    placeholder="Dhaka / Remote"
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="qa-work-mode" className="block text-xs font-medium text-[#A1A1AA]">
                    Work mode
                  </label>
                  <select
                    id="qa-work-mode"
                    {...register("work_mode")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  >
                    <option value="">Unspecified</option>
                    <option value="onsite">Onsite</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="qa-priority" className="block text-xs font-medium text-[#A1A1AA]">
                    Priority
                  </label>
                  <select
                    id="qa-priority"
                    {...register("priority")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  >
                    <option value={1}>P1 (High)</option>
                    <option value={2}>P2 (Normal)</option>
                    <option value={3}>P3 (Low)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="qa-sal-min" className="block text-xs font-medium text-[#A1A1AA]">
                    Salary min
                  </label>
                  <input
                    id="qa-sal-min"
                    type="number"
                    {...register("salary_min")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="qa-sal-max" className="block text-xs font-medium text-[#A1A1AA]">
                    Salary max
                  </label>
                  <input
                    id="qa-sal-max"
                    type="number"
                    {...register("salary_max")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  />
                  {errors.salary_max && (
                    <p className="mt-1 text-xs text-red-400">{errors.salary_max.message}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="qa-sal-cur" className="block text-xs font-medium text-[#A1A1AA]">
                    Currency
                  </label>
                  <input
                    id="qa-sal-cur"
                    {...register("salary_currency")}
                    placeholder="BDT"
                    maxLength={3}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm uppercase text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="qa-sal-per" className="block text-xs font-medium text-[#A1A1AA]">
                    Period
                  </label>
                  <select
                    id="qa-sal-per"
                    {...register("salary_period")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  >
                    <option value="">—</option>
                    <option value="month">month</option>
                    <option value="year">year</option>
                    <option value="hour">hour</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qa-deadline" className="block text-xs font-medium text-[#A1A1AA]">
                    Deadline
                  </label>
                  <input
                    id="qa-deadline"
                    type="date"
                    {...register("deadline_on")}
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="qa-tags" className="block text-xs font-medium text-[#A1A1AA]">
                    Tags (comma separated)
                  </label>
                  <input
                    id="qa-tags"
                    {...register("tags")}
                    placeholder="typescript, backend"
                    className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="qa-jd" className="block text-xs font-medium text-[#A1A1AA]">
                  Job description snapshot
                </label>
                <textarea
                  id="qa-jd"
                  rows={4}
                  {...register("job_description")}
                  placeholder="Paste the job description text here…"
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm text-[#FAFAFA]"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#A1A1AA]">
              <input
                type="checkbox"
                checked={addAnother}
                onChange={(e) => setAddAnother(e.target.checked)}
                className="rounded border-[#27272A] bg-[#09090B]"
              />
              Add another after saving
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="jt-btn-secondary rounded-lg px-3.5 py-1.5 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="jt-btn-primary rounded-lg px-4 py-1.5 text-sm disabled:opacity-50"
              >
                {isSubmitting ? "Saving…" : "Save application"}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
