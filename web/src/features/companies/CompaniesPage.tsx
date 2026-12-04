import type { Company } from "@jobtrail/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useCompanies } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { useToast } from "../../components/Toast.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function CompaniesPage() {
  const [q, setQ] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [careersUrl, setCareersUrl] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");

  const { pushToast } = useToast();
  const qc = useQueryClient();
  const companiesQuery = useCompanies(q);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch<Company>("/api/v1/companies", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          website: website.trim(),
          careers_url: careersUrl.trim(),
          location: location.trim(),
          notes: notes.trim(),
        }),
      });
      setName("");
      setWebsite("");
      setCareersUrl("");
      setLocation("");
      setNotes("");
      setShowAdd(false);
      void qc.invalidateQueries({ queryKey: ["companies"] });
      pushToast({ variant: "success", message: "Company added" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to add company",
      });
    }
  };

  const items = companiesQuery.data?.items ?? [];

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Companies</h1>
          <p className="text-xs text-[#71717A]">Tracked employers and career portals</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search companies…"
            className="jt-input rounded-lg px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="jt-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add company
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="jt-panel rounded-2xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Company name *"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="Website URL (https://...)"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <input
              type="url"
              value={careersUrl}
              onChange={(e) => setCareersUrl(e.target.value)}
              placeholder="Careers URL (https://...)"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes…"
            className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-[#27272A] px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B]"
            >
              Save company
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="jt-panel rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
          No companies yet. Companies are created automatically when you log applications.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((c) => (
            <div
              key={c.id}
              className="jt-card rounded-2xl p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CompanyAvatar name={c.name} size="md" />
                  <div>
                    <div className="font-semibold text-[#FAFAFA]">{c.name}</div>
                    {c.location && <div className="text-xs text-[#A1A1AA]">{c.location}</div>}
                  </div>
                </div>
                <Link
                  to={`/applications?q=${encodeURIComponent(c.name)}`}
                  className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-[#A1A1AA] tabular-nums hover:border-[#B7F34A]/30 hover:text-[#B7F34A]"
                >
                  {c.application_count ?? 0} apps
                </Link>
              </div>
              {c.notes && <p className="text-xs text-[#A1A1AA] line-clamp-2">{c.notes}</p>}
              <div className="flex gap-3 text-xs">
                {c.website && isSafeHttpUrl(c.website) && (
                  <a
                    href={c.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#B7F34A] hover:underline"
                  >
                    Website <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {c.careers_url && isSafeHttpUrl(c.careers_url) && (
                  <a
                    href={c.careers_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#B7F34A] hover:underline"
                  >
                    Careers <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
