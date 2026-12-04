import { DocumentKindSchema, type DocumentLink } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Star, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function DocumentsPage() {
  const [kind, setKind] = useState<DocumentLink["kind"]>("resume");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [versionNote, setVersionNote] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const { pushToast } = useToast();
  const qc = useQueryClient();

  const docsQuery = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiFetch<{ items: DocumentLink[] }>("/api/v1/documents"),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/documents", {
        method: "POST",
        body: JSON.stringify({
          kind,
          label: label.trim(),
          url: url.trim(),
          version_note: versionNote.trim(),
          is_default: isDefault,
        }),
      });
      setLabel("");
      setUrl("");
      setVersionNote("");
      setIsDefault(false);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      pushToast({ variant: "success", message: "Document link added" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to save document",
      });
    }
  };

  const toggleDefault = async (doc: DocumentLink) => {
    await apiFetch(`/api/v1/documents/${doc.id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_default: !doc.is_default }),
    });
    void qc.invalidateQueries({ queryKey: ["documents"] });
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/v1/documents/${id}`, { method: "DELETE" });
    void qc.invalidateQueries({ queryKey: ["documents"] });
    pushToast({ variant: "success", message: "Document link removed" });
  };

  const items = docsQuery.data?.items ?? [];

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold">Documents (Links Registry)</h1>
        <p className="text-xs text-[#A1A1AA]">
          Track resume, cover letter, and portfolio URLs (Drive/GitHub). Files are linked, not
          uploaded.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            aria-label="Document kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as DocumentLink["kind"])}
            className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
          >
            {DocumentKindSchema.options.map((k) => (
              <option key={k} value={k}>
                {k.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <input
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (e.g. CV-Backend-v3) *"
            className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Link URL (https://...)"
            className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            value={versionNote}
            onChange={(e) => setVersionNote(e.target.value)}
            placeholder="Version note (optional)"
            className="flex-1 min-w-[200px] rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
          <label className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA]">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Set as default for {kind.replace(/_/g, " ")}
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add link
          </button>
        </div>
      </form>

      {items.length === 0 ? (
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-8 text-center text-sm text-[#A1A1AA]">
          No document links saved yet.
        </div>
      ) : (
        <ul className="divide-y divide-[#27272A] rounded-xl border border-[#27272A] bg-[#111114]">
          {items.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#18181B] px-1.5 py-0.5 text-[10px] uppercase text-[#A1A1AA]">
                    {d.kind.replace(/_/g, " ")}
                  </span>
                  <span className="font-medium text-[#FAFAFA]">{d.label}</span>
                  {d.is_default && (
                    <span className="rounded bg-[#B7F34A]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#B7F34A]">
                      Default
                    </span>
                  )}
                </div>
                {d.version_note && <p className="mt-0.5 text-xs text-[#A1A1AA]">{d.version_note}</p>}
              </div>

              <div className="flex items-center gap-3">
                {d.url && isSafeHttpUrl(d.url) && (
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#B7F34A] hover:underline"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void toggleDefault(d)}
                  title="Toggle default"
                  className={d.is_default ? "text-[#B7F34A]" : "text-[#A1A1AA] hover:text-[#FAFAFA]"}
                >
                  <Star className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${d.label}`}
                  onClick={() => void handleDelete(d.id)}
                  className="text-[#A1A1AA] hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
