import type { Contact } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useCompanies } from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import { Textarea } from "../../components/ui/textarea.js";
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
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Contacts</h1>
          <p className="text-xs text-zinc-500">Recruiters, hiring managers, and referrers</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search contacts…"
            className="h-8 w-52 text-xs"
          />
          <Button onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            Add contact
          </Button>
        </div>
      </div>

      {showAdd && (
        <Card>
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name *"
                />
                <Select
                  value={companyId || "__none__"}
                  onValueChange={(v) => setCompanyId(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="No company" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">No company</SelectItem>
                    {(companiesQuery.data?.items ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Role (e.g. Technical Recruiter)"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                />
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone"
                />
                <Input
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="LinkedIn URL"
                />
              </div>
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes…"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowAdd(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save contact</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            No contacts yet. Add recruiters, hiring managers, or referrers.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((ct) => (
            <Card key={ct.id}>
              <CardContent className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-1 text-sm">
                  <div className="font-semibold text-[#FAFAFA]">{ct.name}</div>
                  <div className="text-xs text-zinc-400">
                    {[ct.role_title, ct.company_name].filter(Boolean).join(" · ") || "—"}
                  </div>
                  {ct.email && <div className="text-xs text-zinc-400">{ct.email}</div>}
                  {ct.phone && <div className="text-xs text-zinc-400">{ct.phone}</div>}
                  {ct.linkedin_url && isSafeHttpUrl(ct.linkedin_url) && (
                    <a
                      href={ct.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-zinc-200 hover:text-white hover:underline"
                    >
                      LinkedIn <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${ct.name}`}
                  onClick={() => void handleDelete(ct.id)}
                  className="text-zinc-400 hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
