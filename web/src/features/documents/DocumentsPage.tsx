import { DocumentKindSchema, type DocumentLink } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus, Star, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import { Input } from "../../components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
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
    <div className="w-full space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Documents (Links Registry)</h1>
        <p className="text-xs text-zinc-400">
          Track resume, cover letter, and portfolio URLs (Drive/GitHub). Files are linked, not
          uploaded.
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select value={kind} onValueChange={(v) => setKind(v as DocumentLink["kind"])}>
                <SelectTrigger aria-label="Document kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DocumentKindSchema.options.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k.replace(/_/g, " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Label (e.g. CV-Backend-v3) *"
              />
              <Input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Link URL (https://...)"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Input
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="Version note (optional)"
                className="flex-1 min-w-[200px]"
              />
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
                <Checkbox
                  checked={isDefault}
                  onCheckedChange={(checked) => setIsDefault(Boolean(checked))}
                />
                Set as default for {kind.replace(/_/g, " ")}
              </label>
              <Button type="submit">
                <Plus className="h-3.5 w-3.5" />
                Add link
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            No document links saved yet.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-zinc-800/80">
            {items.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="uppercase">
                      {d.kind.replace(/_/g, " ")}
                    </Badge>
                    <span className="font-medium text-[#FAFAFA]">{d.label}</span>
                    {d.is_default && <Badge variant="accent">Default</Badge>}
                  </div>
                  {d.version_note && (
                    <p className="mt-0.5 text-xs text-zinc-400">{d.version_note}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {d.url && isSafeHttpUrl(d.url) && (
                    <Button variant="link" size="sm" asChild>
                      <a href={d.url} target="_blank" rel="noopener noreferrer">
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void toggleDefault(d)}
                    title="Toggle default"
                    className={d.is_default ? "text-[#B7F34A]" : "text-zinc-400"}
                  >
                    <Star className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${d.label}`}
                    onClick={() => void handleDelete(d.id)}
                    className="text-zinc-400 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
