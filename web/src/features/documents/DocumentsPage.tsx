import {
  DocumentKindSchema,
  MAX_DOCUMENT_UPLOAD_BYTES,
  type DocumentLink,
} from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, Link2, Plus, Star, Trash2, Upload } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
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
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

function formatFileSize(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export function DocumentsPage() {
  const [mode, setMode] = useState<"upload" | "link">("upload");
  const [kind, setKind] = useState<DocumentLink["kind"]>("resume");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [versionNote, setVersionNote] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { pushToast } = useToast();
  const qc = useQueryClient();

  const docsQuery = useQuery({
    queryKey: ["documents"],
    queryFn: () =>
      apiFetch<{ items: DocumentLink[]; storage_enabled?: boolean }>("/api/v1/documents"),
  });

  const storageEnabled = docsQuery.data?.storage_enabled ?? true;
  const effectiveMode = !storageEnabled ? "link" : mode;

  const handleFileChange = (file: File | null) => {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!isPdfFile(file)) {
      pushToast({ variant: "error", message: "Only PDF files (.pdf) are supported." });
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSelectedFile(null);
      return;
    }
    if (file.size <= 0 || file.size > MAX_DOCUMENT_UPLOAD_BYTES) {
      pushToast({ variant: "error", message: "PDF must be 10 MB or smaller." });
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    if (!label.trim()) {
      setLabel(file.name.replace(/\.pdf$/i, "").slice(0, 120));
    }
  };

  const resetForm = () => {
    setLabel("");
    setUrl("");
    setSelectedFile(null);
    setVersionNote("");
    setIsDefault(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      if (effectiveMode === "upload") {
        if (!selectedFile) {
          pushToast({ variant: "error", message: "Choose a PDF file to upload." });
          return;
        }
        const { document_id, upload_url } = await apiFetch<{
          document_id: string;
          upload_url: string;
          expires_in: number;
        }>("/api/v1/documents/upload-url", {
          method: "POST",
          body: JSON.stringify({
            kind,
            label: label.trim(),
            file_name: selectedFile.name,
            content_type: "application/pdf",
            size_bytes: selectedFile.size,
            version_note: versionNote.trim(),
          }),
        });

        const putRes = await fetch(upload_url, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: selectedFile,
        });
        if (!putRes.ok) {
          throw new Error(`Storage upload failed (HTTP ${putRes.status})`);
        }

        await apiFetch<DocumentLink>(`/api/v1/documents/${document_id}/confirm`, {
          method: "POST",
          body: JSON.stringify({ is_default: isDefault }),
        });

        resetForm();
        void qc.invalidateQueries({ queryKey: ["documents"] });
        pushToast({ variant: "success", message: "PDF uploaded" });
      } else {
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
        resetForm();
        void qc.invalidateQueries({ queryKey: ["documents"] });
        pushToast({ variant: "success", message: "Document link added" });
      }
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to save document",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewPdf = async (doc: DocumentLink) => {
    setOpeningId(doc.id);
    try {
      const { url: signedUrl } = await apiFetch<{ url: string }>(
        `/api/v1/documents/${doc.id}/download-url`,
      );
      if (isSafeHttpUrl(signedUrl)) {
        window.open(signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to open PDF",
      });
    } finally {
      setOpeningId(null);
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
    pushToast({ variant: "success", message: "Document removed" });
  };

  const items = docsQuery.data?.items ?? [];

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Documents</h1>
          <p className="text-xs text-zinc-400">
            Upload PDF resumes and cover letters (up to 10 MB) or save external links (Drive,
            GitHub, portfolio).
          </p>
        </div>

        <Tabs
          value={effectiveMode}
          onValueChange={(v) => setMode(v as "upload" | "link")}
        >
          <TabsList>
            <TabsTrigger value="upload" disabled={!storageEnabled} className="gap-1.5 text-xs">
              <Upload className="h-3.5 w-3.5" />
              Upload PDF
            </TabsTrigger>
            <TabsTrigger value="link" className="gap-1.5 text-xs">
              <Link2 className="h-3.5 w-3.5" />
              Save link
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {!storageEnabled && (
        <p className="rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-400">
          Direct PDF uploads are unavailable because object storage is not configured on the
          server. External document links still work normally.
        </p>
      )}

      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleSubmit} className="space-y-3">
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
              {effectiveMode === "upload" ? (
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label="PDF file"
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  className="file:mr-3 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-zinc-200 hover:file:bg-zinc-700"
                />
              ) : (
                <Input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="Link URL (https://...)"
                />
              )}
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
              <Button type="submit" disabled={submitting}>
                {effectiveMode === "upload" ? (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    {submitting ? "Uploading…" : "Upload PDF"}
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    {submitting ? "Saving…" : "Add link"}
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-zinc-400">
            No documents saved yet.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-zinc-800/80">
            {items.map((d) => {
              const sizeText = formatFileSize(d.size_bytes);
              return (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="uppercase">
                        {d.kind.replace(/_/g, " ")}
                      </Badge>
                      <span className="font-medium text-[#FAFAFA]">{d.label}</span>
                      {d.has_file && (
                        <Badge variant="outline" className="gap-1 text-zinc-300">
                          <FileText className="h-3 w-3" />
                          PDF{sizeText ? ` · ${sizeText}` : ""}
                        </Badge>
                      )}
                      {d.is_default && <Badge variant="accent">Default</Badge>}
                    </div>
                    {d.file_name && (
                      <p className="mt-0.5 text-xs text-zinc-500">{d.file_name}</p>
                    )}
                    {d.version_note && (
                      <p className="mt-0.5 text-xs text-zinc-400">{d.version_note}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {d.has_file && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={openingId === d.id}
                        onClick={() => void handleViewPdf(d)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {openingId === d.id ? "Opening…" : "View PDF"}
                      </Button>
                    )}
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
                      className={d.is_default ? "text-zinc-100" : "text-zinc-500"}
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
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
