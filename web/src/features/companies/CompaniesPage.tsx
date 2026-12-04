import type { Company } from "@jobtrail/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useCompanies } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { useToast } from "../../components/Toast.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { Textarea } from "../../components/ui/textarea.js";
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
          <p className="text-xs text-zinc-500">Tracked employers and career portals</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search companies…"
            className="h-8 w-52 text-xs"
          />
          <Button onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            Add company
          </Button>
        </div>
      </div>

      {showAdd && (
        <Card>
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Company name *"
                />
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location"
                />
                <Input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="Website URL (https://...)"
                />
                <Input
                  type="url"
                  value={careersUrl}
                  onChange={(e) => setCareersUrl(e.target.value)}
                  placeholder="Careers URL (https://...)"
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
                <Button type="submit">Save company</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            No companies yet. Companies are created automatically when you log applications.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((c) => (
            <Card key={c.id}>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CompanyAvatar name={c.name} size="md" />
                    <div>
                      <div className="font-semibold text-[#FAFAFA]">{c.name}</div>
                      {c.location && <div className="text-xs text-zinc-400">{c.location}</div>}
                    </div>
                  </div>
                  <Link to={`/applications?q=${encodeURIComponent(c.name)}`}>
                    <Badge variant="secondary" className="font-mono tabular-nums hover:border-zinc-500 hover:text-zinc-100">
                      {c.application_count ?? 0} apps
                    </Badge>
                  </Link>
                </div>
                {c.notes && <p className="text-xs text-zinc-400 line-clamp-2">{c.notes}</p>}
                <div className="flex gap-3 text-xs">
                  {c.website && isSafeHttpUrl(c.website) && (
                    <a
                      href={c.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-200 hover:text-white hover:underline"
                    >
                      Website <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {c.careers_url && isSafeHttpUrl(c.careers_url) && (
                    <a
                      href={c.careers_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-200 hover:text-white hover:underline"
                    >
                      Careers <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
