import type { Company } from "@jobtrail/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useCompanies, useDeleteCompany } from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { useToast } from "../../components/Toast.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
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
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [confirmCascade, setConfirmCascade] = useState(false);

  const { pushToast } = useToast();
  const qc = useQueryClient();
  const companiesQuery = useCompanies(q);
  const deleteCompanyMut = useDeleteCompany();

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

  const openDeleteDialog = (company: Company) => {
    setDeleteTarget(company);
    setConfirmCascade(false);
  };

  const closeDeleteDialog = () => {
    setDeleteTarget(null);
    setConfirmCascade(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const totalApps =
      (deleteTarget.application_count ?? 0) + (deleteTarget.archived_application_count ?? 0);
    if (totalApps > 0 && !confirmCascade) return;

    try {
      await deleteCompanyMut.mutateAsync({
        id: deleteTarget.id,
        cascade: totalApps > 0,
      });
      pushToast({ variant: "success", message: `${deleteTarget.name} removed` });
      closeDeleteDialog();
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to delete company",
      });
    }
  };

  const items = companiesQuery.data?.items ?? [];
  const targetActiveApps = deleteTarget?.application_count ?? 0;
  const targetArchivedApps = deleteTarget?.archived_application_count ?? 0;
  const targetTotalApps = targetActiveApps + targetArchivedApps;
  const targetContacts = deleteTarget?.contact_count ?? 0;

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
          {items.map((c) => {
            const activeCount = c.application_count ?? 0;
            const archivedCount = c.archived_application_count ?? 0;
            const appsPath = `/applications?q=${encodeURIComponent(c.name)}${
              archivedCount > 0 ? "&archived=include" : ""
            }`;
            return (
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
                    <div className="flex items-center gap-1.5">
                      <Link to={appsPath}>
                        <Badge
                          variant="secondary"
                          className="font-mono tabular-nums hover:border-zinc-500 hover:text-zinc-100"
                        >
                          {activeCount} apps{archivedCount > 0 ? ` · ${archivedCount} archived` : ""}
                        </Badge>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => openDeleteDialog(c)}
                        className="h-7 w-7 text-zinc-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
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
            );
          })}
        </div>
      )}

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && closeDeleteDialog()}>
        <DialogContent showClose={false} className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.name}</DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-relaxed text-zinc-400">
              {targetTotalApps === 0 ? (
                <>
                  This company has no applications.
                  {targetContacts > 0
                    ? ` ${targetContacts} linked contact${targetContacts === 1 ? "" : "s"} will remain in Contacts without a company.`
                    : " Any linked contacts will remain in Contacts without a company."}
                </>
              ) : (
                <>
                  {deleteTarget?.name} currently has{" "}
                  <span className="font-medium text-zinc-200">{targetActiveApps} active</span> and{" "}
                  <span className="font-medium text-zinc-200">{targetArchivedApps} archived</span>{" "}
                  application{targetTotalApps === 1 ? "" : "s"}
                  {targetContacts > 0
                    ? `, plus ${targetContacts} linked contact${
                        targetContacts === 1 ? "" : "s"
                      } (contacts will be kept without a company)`
                    : ""}
                  .
                </>
              )}
            </DialogDescription>
            {targetTotalApps > 0 && deleteTarget && (
              <Link
                to={`/applications?q=${encodeURIComponent(deleteTarget.name)}&archived=include`}
                onClick={closeDeleteDialog}
                className="inline-block pt-1 text-xs text-zinc-200 underline hover:text-white"
              >
                View linked applications first
              </Link>
            )}
          </DialogHeader>

          {targetTotalApps > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-red-900/50 bg-red-950/20 p-3 text-xs leading-relaxed text-zinc-200">
              <Checkbox
                checked={confirmCascade}
                onCheckedChange={(checked) => setConfirmCascade(checked === true)}
                className="mt-0.5"
              />
              <span>
                Also permanently delete all {targetTotalApps} application
                {targetTotalApps === 1 ? "" : "s"} (including interviews, notes, and reminders)
              </span>
            </label>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={closeDeleteDialog}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={(targetTotalApps > 0 && !confirmCascade) || deleteCompanyMut.isPending}
              onClick={() => void handleConfirmDelete()}
            >
              {deleteCompanyMut.isPending ? "Deleting…" : "Delete company"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
