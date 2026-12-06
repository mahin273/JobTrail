import type {
  ApplicationDetail,
  ApplicationStatus,
  ApplicationSummary,
  Company,
  Note,
  Tag,
  TimelineItem,
  UsageResponse,
  UserProfile,
} from "@jobtrail/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadOfflineSnapshot, saveOfflineSnapshot } from "../lib/offlineCache.js";
import { apiFetch } from "./client.js";

export interface ApplicationsQueryParams {
  status?: string[];
  q?: string;
  source?: string;
  priority?: string;
  tag?: string;
  archived?: string;
  stale?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

export function buildAppsQueryString(params: ApplicationsQueryParams): string {
  const sp = new URLSearchParams();
  if (params.status) {
    for (const s of params.status) sp.append("status", s);
  }
  if (params.q) sp.set("q", params.q);
  if (params.source) sp.set("source", params.source);
  if (params.priority) sp.set("priority", params.priority);
  if (params.tag) sp.set("tag", params.tag);
  if (params.archived) sp.set("archived", params.archived);
  if (params.stale) sp.set("stale", params.stale);
  if (params.sort) sp.set("sort", params.sort);
  if (params.limit !== undefined) sp.set("limit", String(params.limit));
  if (params.offset !== undefined) sp.set("offset", String(params.offset));
  const str = sp.toString();
  return str ? `?${str}` : "";
}

export function useApplications(params: ApplicationsQueryParams, enabled = true) {
  const qs = buildAppsQueryString(params);
  return useQuery({
    queryKey: ["applications", params],
    enabled,
    queryFn: async () => {
      try {
        const res = await apiFetch<{
          items: ApplicationSummary[];
          total: number;
          limit: number;
          offset: number;
        }>(`/api/v1/applications${qs}`);
        void saveOfflineSnapshot(`apps:${qs}`, res);
        return res;
      } catch (err) {
        const cached = await loadOfflineSnapshot<{
          items: ApplicationSummary[];
          total: number;
          limit: number;
          offset: number;
        }>(`apps:${qs}`);
        if (cached) return { ...cached, _fromOfflineCache: true as const };
        throw err;
      }
    },
    staleTime: 30_000,
  });
}

export function useApplication(id: string | undefined) {
  return useQuery({
    queryKey: ["application", id],
    enabled: Boolean(id),
    queryFn: () =>
      apiFetch<ApplicationDetail>(
        `/api/v1/applications/${id}?expand=events,notes,interviews,reminders`,
      ),
    staleTime: 15_000,
  });
}

export function useApplicationEvents(id: string | undefined) {
  return useQuery({
    queryKey: ["application-events", id],
    enabled: Boolean(id),
    queryFn: () => apiFetch<{ items: TimelineItem[] }>(`/api/v1/applications/${id}/events`),
  });
}

export function useCompanies(q = "") {
  return useQuery({
    queryKey: ["companies", q],
    queryFn: () =>
      apiFetch<{ items: Company[]; total: number }>(
        `/api/v1/companies?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      ),
    staleTime: 60_000,
  });
}

export function useTags() {
  return useQuery({
    queryKey: ["tags"],
    queryFn: () => apiFetch<{ items: Tag[] }>("/api/v1/tags"),
    staleTime: 60_000,
  });
}

export function useDuplicatesCheck(input: {
  job_url?: string;
  company?: string;
  title?: string;
}) {
  const hasInput = Boolean(
    (input.job_url && input.job_url.length > 8) ||
      (input.company && input.title && input.title.length >= 3),
  );
  return useQuery({
    queryKey: ["duplicates", input],
    enabled: hasInput,
    queryFn: () => {
      const sp = new URLSearchParams();
      if (input.job_url) sp.set("job_url", input.job_url);
      if (input.company) sp.set("company", input.company);
      if (input.title) sp.set("title", input.title);
      return apiFetch<{
        matches: Array<{
          id: string;
          reason: "same_url" | "possible_duplicate";
          title: string;
          company: string;
          applied_on: string | null;
        }>;
      }>(`/api/v1/applications/duplicates?${sp.toString()}`);
    },
    staleTime: 10_000,
  });
}

export function useCreateApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<ApplicationDetail>("/api/v1/applications", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["companies"] });
      void qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useUpdateApplication(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<ApplicationDetail>(`/api/v1/applications/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["application", id] });
      void qc.invalidateQueries({ queryKey: ["companies"] });
    },
  });
}

export function useChangeApplicationStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      to: ApplicationStatus;
      note?: string;
      outcome_reason?: string;
    }) =>
      apiFetch<ApplicationDetail>(`/api/v1/applications/${input.id}/status`, {
        method: "POST",
        body: JSON.stringify({
          to: input.to,
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.outcome_reason !== undefined ? { outcome_reason: input.outcome_reason } : {}),
        }),
      }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["applications"] });
      const prevQueries = qc.getQueriesData<{ items: ApplicationSummary[]; total: number }>({
        queryKey: ["applications"],
      });
      qc.setQueriesData<{ items: ApplicationSummary[]; total: number }>(
        { queryKey: ["applications"] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            items: old.items.map((item) =>
              item.id === input.id ? { ...item, status: input.to } : item,
            ),
          };
        },
      );
      return { prevQueries };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prevQueries) {
        for (const [key, data] of ctx.prevQueries) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["application", vars.id] });
    },
  });
}

export function useArchiveApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      apiFetch<ApplicationDetail>(
        `/api/v1/applications/${input.id}/${input.archived ? "archive" : "unarchive"}`,
        { method: "POST" },
      ),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["application", vars.id] });
    },
  });
}

export function useDeleteApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true }>(`/api/v1/applications/${id}?confirm=true`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useDeleteCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; cascade?: boolean }) =>
      apiFetch<{ ok: true }>(
        `/api/v1/companies/${input.id}${input.cascade ? "?cascade=true" : ""}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["companies"] });
      void qc.invalidateQueries({ queryKey: ["contacts"] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["interviews"] });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["me-usage"] });
    },
  });
}

export function useTouchApplication(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<ApplicationDetail>(`/api/v1/applications/${id}/touch`, {
        method: "POST",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["application", id] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useAddNote(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      apiFetch<Note>(`/api/v1/applications/${applicationId}/notes`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["application", applicationId] });
    },
  });
}

export function useDeleteNote(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) =>
      apiFetch<{ ok: true }>(`/api/v1/notes/${noteId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["application", applicationId] });
    },
  });
}

export function useReplaceApplicationTags(applicationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tags: string[]) =>
      apiFetch<{ items: Tag[] }>(`/api/v1/applications/${applicationId}/tags`, {
        method: "PUT",
        body: JSON.stringify({ tags }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["application", applicationId] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useBulkApplications() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      ids: string[];
      action: "archive" | "unarchive" | "status" | "add_tag" | "remove_tag";
      payload?: { status?: ApplicationStatus; tag?: string };
    }) =>
      apiFetch<{ updated: number }>("/api/v1/applications/bulk", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
    },
  });
}

export function useUsage() {
  return useQuery({
    queryKey: ["me-usage"],
    queryFn: () => apiFetch<UsageResponse>("/api/v1/me/usage"),
  });
}

export function useApiTokens() {
  return useQuery({
    queryKey: ["api-tokens"],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          name: string;
          scopes: string[];
          last_used_at: string | null;
          expires_at: string | null;
          created_at: string;
        }>;
      }>("/api/v1/tokens"),
  });
}

export function useUpdateMe() {
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<UserProfile>("/api/v1/me", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
  });
}
