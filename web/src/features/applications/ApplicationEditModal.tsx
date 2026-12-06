import { zodResolver } from "@hookform/resolvers/zod";
import {
  ApplicationStatusSchema,
  EmploymentTypeSchema,
  SalaryPeriodSchema,
  WorkModeSchema,
  type ApplicationDetail,
  type ApplicationSummary,
  type Company,
  type DocumentLink,
} from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiClientError, apiFetch } from "../../api/client.js";
import {
  useApplication,
  useChangeApplicationStatus,
  useCompanies,
  useReplaceApplicationTags,
  useUpdateApplication,
} from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { Button } from "../../components/ui/button.js";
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
import { APPLICATION_SOURCES, EMPLOYMENT_TYPES } from "./applicationOptions.js";

const EditApplicationSchema = z
  .object({
    company: z.string().trim().min(1, "Company is required").max(200),
    title: z.string().trim().min(1, "Role title is required").max(200),
    status: ApplicationStatusSchema,
    source: z.string().trim().min(1, "Source is required").max(40),
    applied_on: z.string(),
    deadline_on: z.string(),
    job_url: z.string().trim().max(2048),
    location: z.string().trim().max(200),
    work_mode: WorkModeSchema.or(z.literal("")),
    employment_type: EmploymentTypeSchema.or(z.literal("")),
    priority: z.enum(["1", "2", "3"]),
    salary_min: z.string(),
    salary_max: z.string(),
    salary_currency: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[A-Za-z]{3}$/.test(v), "Must be a 3-letter currency code"),
    salary_period: SalaryPeriodSchema.or(z.literal("")),
    resume_document_id: z.string(),
    cover_letter_document_id: z.string(),
    outcome_reason: z.string().max(500),
    tags: z.string().max(300),
    job_description: z.string().max(60000),
  })
  .superRefine((val, ctx) => {
    const min = val.salary_min.trim() ? Number(val.salary_min) : null;
    const max = val.salary_max.trim() ? Number(val.salary_max) : null;
    if (min !== null && (!Number.isFinite(min) || min < 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_min"],
        message: "Must be 0 or greater",
      });
    }
    if (max !== null && (!Number.isFinite(max) || max < 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_max"],
        message: "Must be 0 or greater",
      });
    }
    if (min !== null && max !== null && Number.isFinite(min) && Number.isFinite(max) && min > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_max"],
        message: "Must be >= salary min",
      });
    }
  });

type EditApplicationValues = z.infer<typeof EditApplicationSchema>;

function toFormValues(app: ApplicationSummary | ApplicationDetail): EditApplicationValues {
  return {
    company: app.company.name || app.company_name_snapshot,
    title: app.title,
    status: app.status,
    source: app.source,
    applied_on: app.applied_on ?? "",
    deadline_on: app.deadline_on ?? "",
    job_url: app.job_url,
    location: app.location,
    work_mode: app.work_mode ?? "",
    employment_type: app.employment_type ?? "",
    priority: (app.priority === 1 || app.priority === 3 ? String(app.priority) : "2") as
      | "1"
      | "2"
      | "3",
    salary_min: app.salary_min != null ? String(app.salary_min) : "",
    salary_max: app.salary_max != null ? String(app.salary_max) : "",
    salary_currency: app.salary_currency ?? "",
    salary_period: app.salary_period ?? "",
    resume_document_id: app.resume_document_id ?? "",
    cover_letter_document_id: app.cover_letter_document_id ?? "",
    outcome_reason: app.outcome_reason ?? "",
    tags: app.tags.map((t) => t.name).join(", "),
    job_description: "job_description" in app ? app.job_description : "",
  };
}

function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(trimmed);
  }
  return list;
}

async function resolveCompanyId(
  companyName: string,
  currentApp: ApplicationSummary,
  knownCompanies: Company[],
): Promise<string | undefined> {
  const trimmed = companyName.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower === currentApp.company.name.toLowerCase() ||
    lower === currentApp.company_name_snapshot.toLowerCase()
  ) {
    return undefined;
  }

  const existing = knownCompanies.find((c) => c.name.toLowerCase() === lower);
  if (existing) {
    return existing.id === currentApp.company.id ? undefined : existing.id;
  }

  try {
    const created = await apiFetch<Company>("/api/v1/companies", {
      method: "POST",
      body: JSON.stringify({ name: trimmed }),
    });
    return created.id;
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 409) {
      const search = await apiFetch<{ items: Company[] }>(
        `/api/v1/companies?q=${encodeURIComponent(trimmed)}&limit=50`,
      );
      const match = search.items.find((c) => c.name.toLowerCase() === lower);
      if (match) return match.id;
    }
    throw err;
  }
}

function buildPatchPayload(
  values: EditApplicationValues,
  currentApp: ApplicationSummary,
  detail: ApplicationDetail | undefined,
  companyId: string | undefined,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (companyId) patch.company_id = companyId;

  const title = values.title.trim();
  if (title !== currentApp.title) patch.title = title;
  if (values.source !== currentApp.source) patch.source = values.source;

  const jobUrl = values.job_url.trim();
  if (jobUrl !== currentApp.job_url) patch.job_url = jobUrl;

  const location = values.location.trim();
  if (location !== currentApp.location) patch.location = location;

  const workMode = values.work_mode || null;
  if (workMode !== currentApp.work_mode) patch.work_mode = workMode;

  const employmentType = values.employment_type || null;
  if (employmentType !== currentApp.employment_type) patch.employment_type = employmentType;

  const salaryMin = values.salary_min.trim() ? Number(values.salary_min) : null;
  if (salaryMin !== currentApp.salary_min) patch.salary_min = salaryMin;

  const salaryMax = values.salary_max.trim() ? Number(values.salary_max) : null;
  if (salaryMax !== currentApp.salary_max) patch.salary_max = salaryMax;

  const salaryCurrency = values.salary_currency.trim()
    ? values.salary_currency.trim().toUpperCase()
    : null;
  if (salaryCurrency !== currentApp.salary_currency) patch.salary_currency = salaryCurrency;

  const salaryPeriod = values.salary_period || null;
  if (salaryPeriod !== currentApp.salary_period) patch.salary_period = salaryPeriod;

  const priority = Number(values.priority) || 2;
  if (priority !== currentApp.priority) patch.priority = priority;

  const appliedOn = values.applied_on || null;
  if (appliedOn !== currentApp.applied_on) patch.applied_on = appliedOn;

  const deadlineOn = values.deadline_on || null;
  if (deadlineOn !== currentApp.deadline_on) patch.deadline_on = deadlineOn;

  const resumeId = values.resume_document_id || null;
  if (resumeId !== currentApp.resume_document_id) patch.resume_document_id = resumeId;

  const coverId = values.cover_letter_document_id || null;
  if (coverId !== currentApp.cover_letter_document_id) {
    patch.cover_letter_document_id = coverId;
  }

  const outcomeReason = values.outcome_reason.trim();
  if (outcomeReason !== (currentApp.outcome_reason ?? "")) {
    patch.outcome_reason = outcomeReason;
  }

  if (detail && values.job_description !== detail.job_description) {
    patch.job_description = values.job_description;
  }

  return patch;
}

export function ApplicationEditModal({
  application,
  open,
  onClose,
}: {
  application: ApplicationSummary | ApplicationDetail | null;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const appId = application?.id ?? "";

  const detailQuery = useApplication(open && appId ? appId : undefined);
  const companiesQuery = useCompanies();
  const docsQuery = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiFetch<{ items: DocumentLink[] }>("/api/v1/documents"),
    enabled: open,
  });

  const updateApp = useUpdateApplication(appId);
  const changeStatus = useChangeApplicationStatus();
  const replaceTags = useReplaceApplicationTags(appId);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<EditApplicationValues>({
    resolver: zodResolver(EditApplicationSchema),
    defaultValues: application ? toFormValues(application) : undefined,
  });

  useEffect(() => {
    if (open && application) {
      reset(toFormValues(application));
    }
  }, [open, application, reset]);

  useEffect(() => {
    if (open && detailQuery.data && !dirtyFields.job_description) {
      setValue("job_description", detailQuery.data.job_description);
    }
  }, [open, detailQuery.data, dirtyFields.job_description, setValue]);

  if (!open || !application) return null;

  const currentApp = detailQuery.data ?? application;
  const currentDetail =
    detailQuery.data ?? ("job_description" in application ? application : undefined);
  const jdLoading = !currentDetail && detailQuery.isLoading;

  const docs = docsQuery.data?.items ?? [];
  const resumes = docs.filter((d) => d.kind === "resume");
  const coverLetters = docs.filter((d) => d.kind === "cover_letter");

  const sourceValue = watch("source");
  const hasCustomSource =
    Boolean(sourceValue) && !APPLICATION_SOURCES.some((s) => s.value === sourceValue);

  const onSubmit = async (values: EditApplicationValues) => {
    try {
      const companyId = await resolveCompanyId(
        values.company,
        currentApp,
        companiesQuery.data?.items ?? [],
      );
      const patch = buildPatchPayload(values, currentApp, currentDetail, companyId);
      const statusChanged = values.status !== currentApp.status;

      const nextTags = parseTagList(values.tags);
      const existingTags = currentApp.tags.map((t) => t.name);
      const tagsChanged =
        nextTags.length !== existingTags.length ||
        nextTags.some((t, i) => t !== existingTags[i]);

      if (Object.keys(patch).length > 0) {
        await updateApp.mutateAsync(patch);
      }
      if (statusChanged) {
        await changeStatus.mutateAsync({
          id: currentApp.id,
          to: values.status,
          ...(values.outcome_reason.trim()
            ? { outcome_reason: values.outcome_reason.trim() }
            : {}),
        });
      }
      if (tagsChanged) {
        await replaceTags.mutateAsync(nextTags);
      }

      if (companyId) {
        void qc.invalidateQueries({ queryKey: ["companies"] });
      }

      pushToast({ variant: "success", message: "Application updated" });
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.fields) {
        let firstField: keyof EditApplicationValues | null = null;
        for (const [k, msg] of Object.entries(err.fields)) {
          if (k in values) {
            const fieldKey = k as keyof EditApplicationValues;
            setError(fieldKey, { message: msg });
            if (!firstField) firstField = fieldKey;
          }
        }
        if (firstField) setFocus(firstField);
      } else {
        pushToast({
          variant: "error",
          message: err instanceof Error ? err.message : "Failed to save changes",
        });
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="border-b border-zinc-800 pb-3.5">
          <DialogTitle>Edit application</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-company">Company *</Label>
              <Input
                id="edit-company"
                list="edit-company-suggestions"
                aria-describedby={errors.company ? "edit-company-err" : undefined}
                {...register("company")}
              />
              <datalist id="edit-company-suggestions">
                {(companiesQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
              {errors.company && (
                <p id="edit-company-err" className="text-xs text-red-400">
                  {errors.company.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-title">Role title *</Label>
              <Input
                id="edit-title"
                aria-describedby={errors.title ? "edit-title-err" : undefined}
                {...register("title")}
              />
              {errors.title && (
                <p id="edit-title-err" className="text-xs text-red-400">
                  {errors.title.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-status">Status</Label>
              <Select
                value={watch("status")}
                onValueChange={(v) => setValue("status", v as EditApplicationValues["status"])}
              >
                <SelectTrigger id="edit-status" aria-label="Status">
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
              <Label htmlFor="edit-source">Source</Label>
              <Select
                value={sourceValue}
                onValueChange={(v) => setValue("source", v)}
              >
                <SelectTrigger id="edit-source" aria-label="Source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hasCustomSource && <SelectItem value={sourceValue}>{sourceValue}</SelectItem>}
                  {APPLICATION_SOURCES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-priority">Priority</Label>
              <Select
                value={watch("priority")}
                onValueChange={(v) => setValue("priority", v as EditApplicationValues["priority"])}
              >
                <SelectTrigger id="edit-priority" aria-label="Priority">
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-applied">Applied date</Label>
              <Input
                id="edit-applied"
                type="date"
                {...register("applied_on")}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-deadline">Deadline</Label>
              <Input
                id="edit-deadline"
                type="date"
                {...register("deadline_on")}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-url">Job URL</Label>
              <Input
                id="edit-url"
                type="url"
                aria-describedby={errors.job_url ? "edit-url-err" : undefined}
                {...register("job_url")}
                placeholder="https://..."
              />
              {errors.job_url && (
                <p id="edit-url-err" className="text-xs text-red-400">
                  {errors.job_url.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-location">Location</Label>
              <Input id="edit-location" {...register("location")} placeholder="Dhaka / Remote" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-work-mode">Work mode</Label>
              <Select
                value={watch("work_mode") || "__none__"}
                onValueChange={(v) =>
                  setValue(
                    "work_mode",
                    (v === "__none__" ? "" : v) as EditApplicationValues["work_mode"],
                  )
                }
              >
                <SelectTrigger id="edit-work-mode" aria-label="Work mode">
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
              <Label htmlFor="edit-employment-type">Employment type</Label>
              <Select
                value={watch("employment_type") || "__none__"}
                onValueChange={(v) =>
                  setValue(
                    "employment_type",
                    (v === "__none__" ? "" : v) as EditApplicationValues["employment_type"],
                  )
                }
              >
                <SelectTrigger id="edit-employment-type" aria-label="Employment type">
                  <SelectValue placeholder="Unspecified" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Unspecified</SelectItem>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Separator />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-sal-min">Salary min</Label>
              <Input id="edit-sal-min" type="number" min={0} {...register("salary_min")} />
              {errors.salary_min && (
                <p className="text-xs text-red-400">{errors.salary_min.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-sal-max">Salary max</Label>
              <Input id="edit-sal-max" type="number" min={0} {...register("salary_max")} />
              {errors.salary_max && (
                <p className="text-xs text-red-400">{errors.salary_max.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-sal-cur">Currency</Label>
              <Input
                id="edit-sal-cur"
                {...register("salary_currency")}
                placeholder="BDT"
                maxLength={3}
                className="uppercase"
              />
              {errors.salary_currency && (
                <p className="text-xs text-red-400">{errors.salary_currency.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-sal-per">Period</Label>
              <Select
                value={watch("salary_period") || "__none__"}
                onValueChange={(v) =>
                  setValue(
                    "salary_period",
                    (v === "__none__" ? "" : v) as EditApplicationValues["salary_period"],
                  )
                }
              >
                <SelectTrigger id="edit-sal-per" aria-label="Salary period">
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
              <Label htmlFor="edit-resume">Resume version</Label>
              <Select
                value={watch("resume_document_id") || "__none__"}
                onValueChange={(v) =>
                  setValue("resume_document_id", v === "__none__" ? "" : v)
                }
              >
                <SelectTrigger id="edit-resume" aria-label="Resume version">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None</SelectItem>
                  {resumes.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-cover">Cover letter version</Label>
              <Select
                value={watch("cover_letter_document_id") || "__none__"}
                onValueChange={(v) =>
                  setValue("cover_letter_document_id", v === "__none__" ? "" : v)
                }
              >
                <SelectTrigger id="edit-cover" aria-label="Cover letter version">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None</SelectItem>
                  {coverLetters.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-tags">Tags (comma separated)</Label>
              <Input id="edit-tags" {...register("tags")} placeholder="typescript, backend" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-outcome">Outcome reason</Label>
              <Input
                id="edit-outcome"
                {...register("outcome_reason")}
                placeholder="Optional note on offer/rejection"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-jd">Job description snapshot</Label>
            <Textarea
              id="edit-jd"
              rows={5}
              disabled={jdLoading}
              placeholder={jdLoading ? "Loading job description…" : "Paste the job description text here…"}
              {...register("job_description")}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
