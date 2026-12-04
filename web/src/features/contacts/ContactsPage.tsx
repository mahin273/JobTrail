import type { Contact } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useCompanies } from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function ContactsPage() {
  const [q, setQ] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [notes, setNotes] = useState("");

  const { pushToast } = useToast();
  const qc = useQueryClient();
  const companiesQuery = useCompanies();
  const contactsQuery = useQuery({
    queryKey: ["contacts", q],
    queryFn: () =>
      apiFetch<{ items: Contact[]; total: number }>(
        `/api/v1/contacts?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      ),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/contacts", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          company_id: companyId || null,
          role_title: roleTitle.trim(),
          email: email.trim() || null,
          phone: phone.trim(),
          linkedin_url: linkedinUrl.trim(),
          notes: notes.trim(),
        }),
      });
      setName("");
      setCompanyId("");
      setRoleTitle("");
      setEmail("");
      setPhone("");
      setLinkedinUrl("");
      setNotes("");
      setShowAdd(false);
      void qc.invalidateQueries({ queryKey: ["contacts"] });
      pushToast({ variant: "success", message: "Contact added" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to add contact",
      });
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/v1/contacts/${id}`, { method: "DELETE" });
    void qc.invalidateQueries({ queryKey: ["contacts"] });
    pushToast({ variant: "success", message: "Contact removed" });
  };

  const items = contactsQuery.data?.items ?? [];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Contacts</h1>
          <p className="text-xs text-[#71717A]">Recruiters, hiring managers, and referrers</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search contacts…"
            className="jt-input rounded-lg px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="jt-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add contact
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="jt-panel rounded-2xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name *"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
            >
              <option value="">No company</option>
              {(companiesQuery.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="Role (e.g. Technical Recruiter)"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="LinkedIn URL"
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
              Save contact
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="jt-panel rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
          No contacts yet. Add recruiters, hiring managers, or referrers.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((ct) => (
            <div
              key={ct.id}
              className="jt-card rounded-2xl p-4 flex items-start justify-between gap-3"
            >
              <div className="space-y-1 text-sm">
                <div className="font-semibold text-[#FAFAFA]">{ct.name}</div>
                <div className="text-xs text-[#A1A1AA]">
                  {[ct.role_title, ct.company_name].filter(Boolean).join(" · ") || "—"}
                </div>
                {ct.email && <div className="text-xs text-[#A1A1AA]">{ct.email}</div>}
                {ct.phone && <div className="text-xs text-[#A1A1AA]">{ct.phone}</div>}
                {ct.linkedin_url && isSafeHttpUrl(ct.linkedin_url) && (
                  <a
                    href={ct.linkedin_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#B7F34A] hover:underline"
                  >
                    LinkedIn <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                aria-label={`Delete ${ct.name}`}
                onClick={() => void handleDelete(ct.id)}
                className="text-[#A1A1AA] hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
