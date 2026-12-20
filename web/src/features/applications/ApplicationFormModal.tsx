import { zodResolver } from "@hookform/resolvers/zod";
import {
  ApplicationStatusSchema,
  EmploymentTypeSchema,
  SalaryPeriodSchema,
  WorkModeSchema,
  type DocumentLink,
} from "@jobtrail/contracts";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ApiClientError, apiFetch } from "../../api/client.js";
import {
  useCompanies,
  useCreateApplication,
  useDuplicatesCheck,
} from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import { Separator } from "../../components/ui/separator.js";
import { Textarea } from "../../components/ui/textarea.js";
import { todayIsoLocal } from "../../lib/dates.js";
import { APPLICATION_SOURCES } from "./applicationOptions.js";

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
  resume_document_id: z.string(),
  cover_letter_document_id: z.string(),
  job_description: z.string().max(60000),
  tags: z.string().max(300),
});

const LAST_RESUME_KEY = "jobtrail:last-resume-id";

function getStoredLastResumeId(): string {
  try {
    return typeof window !== "undefined" && typeof window.localStorage?.getItem === "function"
      ? (window.localStorage.getItem(LAST_RESUME_KEY) ?? "")
      : "";
  } catch {
    return "";
  }
}

function setStoredLastResumeId(id: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (id && typeof window.localStorage.setItem === "function") {
      window.localStorage.setItem(LAST_RESUME_KEY, id);
    } else if (typeof window.localStorage.removeItem === "function") {
      window.localStorage.removeItem(LAST_RESUME_KEY);
    }
  } catch {
    // Ignore storage errors in private mode.
  }
}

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
  const docsQuery = useQuery({
    queryKey: ["documents"],
    enabled: open,
    queryFn: () => apiFetch<{ items: DocumentLink[] }>("/api/v1/documents"),
  });
  const docs = docsQuery.data?.items ?? [];
  const resumes = docs.filter((d) => d.kind === "resume");
  const coverLetters = docs.filter((d) => d.kind === "cover_letter");

  const {
    register,
    handleSubmit,
    watch,
    setValue,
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
      resume_document_id: "",
      cover_letter_document_id: "",
      job_description: "",
      tags: "",
    },
  });

  useEffect(() => {
    if (!open || resumes.length === 0) return;
    const saved = getStoredLastResumeId();
    if (saved && resumes.some((r) => r.id === saved) && !watch("resume_document_id")) {
      setValue("resume_document_id", saved);
    }
  }, [open, resumes, setValue, watch]);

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
    if (values.resume_document_id) {
      payload.resume_document_id = values.resume_document_id;
      setStoredLastResumeId(values.resume_document_id);
    }
    if (values.cover_letter_document_id) {
      payload.cover_letter_document_id = values.cover_letter_document_id;
    }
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
          resume_document_id: values.resume_document_id,
          cover_letter_document_id: "",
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
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader className="border-b border-zinc-800 pb-3.5">
          <DialogTitle id="quick-add-title">Add application</DialogTitle>
        </DialogHeader>

        {matches.length > 0 && (
          <Alert variant="warning" className="mt-3 items-start justify-start">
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
                    className="text-zinc-100 underline"
                  >
                    Open it
                  </Link>
                </div>
              ))}
            </div>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qa-company">Company *</Label>
              <Input
                id="qa-company"
                list="company-suggestions"
                aria-describedby={errors.company ? "qa-company-err" : undefined}
                {...register("company")}
                placeholder="Acme Systems"
              />
              <datalist id="company-suggestions">
                {(companiesQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
              {errors.company && (
                <p id="qa-company-err" className="text-xs text-red-400">
                  {errors.company.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-title">Role title *</Label>
              <Input
                id="qa-title"
                aria-describedby={errors.title ? "qa-title-err" : undefined}
                {...register("title")}
                placeholder="Junior Backend Engineer"
              />
              {errors.title && (
                <p id="qa-title-err" className="text-xs text-red-400">
                  {errors.title.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qa-status">Status</Label>
              <Select
                value={watch("status")}
                onValueChange={(v) => setValue("status", v as QuickAddValues["status"])}
              >
                <SelectTrigger id="qa-status" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ApplicationStatusSchema.options.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-source">Source</Label>
              <Select
                value={watch("source")}
                onValueChange={(v) => setValue("source", v)}
              >
                <SelectTrigger id="qa-source" aria-label="Source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APPLICATION_SOURCES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-applied">Applied date</Label>
              <Input
                id="qa-applied"
                type="date"
                {...register("applied_on")}
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qa-url">Job URL</Label>
            <Input
              id="qa-url"
              type="url"
              aria-describedby={errors.job_url ? "qa-url-err" : undefined}
              {...register("job_url")}
              placeholder="https://..."
            />
            {errors.job_url && (
              <p id="qa-url-err" className="text-xs text-red-400">
                {errors.job_url.message}
              </p>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowMore((v) => !v)}
            className="px-1 text-zinc-400"
          >
            {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            More details
          </Button>

          {showMore && (
            <div className="space-y-3 pt-1">
              <Separator />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
                <div className="space-y-1.5">
                  <Label htmlFor="qa-location">Location</Label>
                  <Input
                    id="qa-location"
                    {...register("location")}
                    placeholder="Dhaka / Remote"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-work-mode">Work mode</Label>
                  <Select
                    value={watch("work_mode") || "__none__"}
                    onValueChange={(v) =>
                      setValue("work_mode", (v === "__none__" ? "" : v) as QuickAddValues["work_mode"])
                    }
                  >
                    <SelectTrigger id="qa-work-mode">
                      <SelectValue placeholder="Unspecified" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Unspecified</SelectItem>
                      <SelectItem value="onsite">Onsite</SelectItem>
                      <SelectItem value="hybrid">Hybrid</SelectItem>
                      <SelectItem value="remote">Remote</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-priority">Priority</Label>
                  <Select
                    value={watch("priority")}
                    onValueChange={(v) => setValue("priority", v as QuickAddValues["priority"])}
                  >
                    <SelectTrigger id="qa-priority">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">P1 (High)</SelectItem>
                      <SelectItem value="2">P2 (Normal)</SelectItem>
                      <SelectItem value="3">P3 (Low)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qa-sal-min">Salary min</Label>
                  <Input id="qa-sal-min" type="number" {...register("salary_min")} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-sal-max">Salary max</Label>
                  <Input id="qa-sal-max" type="number" {...register("salary_max")} />
                  {errors.salary_max && (
                    <p className="text-xs text-red-400">{errors.salary_max.message}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-sal-cur">Currency</Label>
                  <Input
                    id="qa-sal-cur"
                    {...register("salary_currency")}
                    placeholder="BDT"
                    maxLength={3}
                    className="uppercase"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-sal-per">Period</Label>
                  <Select
                    value={watch("salary_period") || "__none__"}
                    onValueChange={(v) =>
                      setValue(
                        "salary_period",
                        (v === "__none__" ? "" : v) as QuickAddValues["salary_period"],
                      )
                    }
                  >
                    <SelectTrigger id="qa-sal-per">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">—</SelectItem>
                      <SelectItem value="month">month</SelectItem>
                      <SelectItem value="year">year</SelectItem>
                      <SelectItem value="hour">hour</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="qa-deadline">Deadline</Label>
                  <Input id="qa-deadline" type="date" {...register("deadline_on")} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qa-tags">Tags (comma separated)</Label>
                  <Input id="qa-tags" {...register("tags")} placeholder="typescript, backend" />
                </div>
              </div>

              {(resumes.length > 0 || coverLetters.length > 0) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="qa-resume">Resume version</Label>
                    <Select
                      value={watch("resume_document_id") || "__none__"}
                      onValueChange={(v) =>
                        setValue("resume_document_id", v === "__none__" ? "" : v)
                      }
                    >
                      <SelectTrigger id="qa-resume">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {resumes.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qa-cover">Cover letter</Label>
                    <Select
                      value={watch("cover_letter_document_id") || "__none__"}
                      onValueChange={(v) =>
                        setValue("cover_letter_document_id", v === "__none__" ? "" : v)
                      }
                    >
                      <SelectTrigger id="qa-cover">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {coverLetters.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="qa-jd">Job description snapshot</Label>
                <Textarea
                  id="qa-jd"
                  rows={4}
                  {...register("job_description")}
                  placeholder="Paste the job description text here…"
                />
              </div>
            </div>
          )}

          <DialogFooter className="items-center justify-between pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
              <Checkbox
                checked={addAnother}
                onCheckedChange={(checked) => setAddAnother(Boolean(checked))}
              />
              Add another after saving
            </label>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : "Save application"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
