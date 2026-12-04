import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiClientError, apiFetch } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { todayIsoLocal } from "../../lib/dates.js";

export function CapturePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [company, setCompany] = useState(searchParams.get("company") ?? "");
  const [title, setTitle] = useState(searchParams.get("title") ?? "");
  const [jobUrl, setJobUrl] = useState(searchParams.get("url") ?? "");
  const [location, setLocation] = useState(searchParams.get("location") ?? "");
  const [description, setDescription] = useState(searchParams.get("text") ?? "");
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitCapture = async (force = false) => {
    setSubmitting(true);
    setDuplicateId(null);
    try {
      const created = await apiFetch<{ id: string }>("/api/v1/capture", {
        method: "POST",
        body: JSON.stringify({
          company: company.trim(),
          title: title.trim(),
          job_url: jobUrl.trim(),
          location: location.trim(),
          job_description: description,
          status: alreadyApplied ? "applied" : "wishlist",
          ...(alreadyApplied ? { applied_on: todayIsoLocal() } : {}),
          source: "capture",
          force,
        }),
      });
      pushToast({
        variant: "success",
        message: alreadyApplied ? "Saved as Applied" : "Saved to Wishlist",
      });
      navigate(`/applications/${created.id}`);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setDuplicateId(err.fields?.existing_id ?? null);
      } else {
        pushToast({
          variant: "error",
          message: err instanceof Error ? err.message : "Failed to capture job",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitCapture(false);
  };

  return (
    <div className="max-w-lg space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Quick Capture</h1>
        <p className="text-xs text-[#A1A1AA]">
          Review and save a job posting from your share sheet or bookmarklet.
        </p>
      </div>

      {duplicateId && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 space-y-2">
          <p>This job URL is already tracked.</p>
          <div className="flex gap-3">
            <Link to={`/applications/${duplicateId}`} className="text-[#B7F34A] underline">
              Open existing
            </Link>
            <button
              type="button"
              onClick={() => void submitCapture(true)}
              className="text-[#FAFAFA] underline"
            >
              Save anyway
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3"
      >
        <div>
          <label className="block text-xs text-[#A1A1AA]">Company *</label>
          <input
            required
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Acme Systems"
            className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A1A1AA]">Role title *</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Backend Engineer"
            className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A1A1AA]">Job URL</label>
          <input
            type="url"
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            placeholder="https://..."
            className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A1A1AA]">Location</label>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#A1A1AA]">Job description</label>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-[#A1A1AA]">
          <input
            type="checkbox"
            checked={alreadyApplied}
            onChange={(e) => setAlreadyApplied(e.target.checked)}
          />
          I already applied (saves as Applied with today&apos;s date)
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[#B7F34A] px-4 py-2 text-sm font-semibold text-[#09090B] disabled:opacity-50"
        >
          {submitting ? "Saving…" : alreadyApplied ? "Save as Applied" : "Save to Wishlist"}
        </button>
      </form>
    </div>
  );
}
