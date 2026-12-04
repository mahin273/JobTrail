import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiClientError, apiFetch } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/checkbox.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
import { Textarea } from "../../components/ui/textarea.js";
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
    <div className="w-full max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Quick Capture</h1>
        <p className="text-xs text-zinc-400">
          Review and save a job posting from your share sheet or bookmarklet.
        </p>
      </div>

      {duplicateId && (
        <Alert variant="warning">
          <span>This job URL is already tracked.</span>
          <div className="flex gap-3">
            <Link to={`/applications/${duplicateId}`} className="text-[#B7F34A] underline">
              Open existing
            </Link>
            <Button variant="link" size="sm" onClick={() => void submitCapture(true)}>
              Save anyway
            </Button>
          </div>
        </Alert>
      )}

      <Card>
        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Company *</Label>
              <Input
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Acme Systems"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role title *</Label>
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Backend Engineer"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Job URL</Label>
              <Input
                type="url"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Location</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Job description</Label>
              <Textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
              <Checkbox
                checked={alreadyApplied}
                onCheckedChange={(checked) => setAlreadyApplied(Boolean(checked))}
              />
              I already applied (saves as Applied with today&apos;s date)
            </label>

            <Button type="submit" size="lg" disabled={submitting} className="w-full">
              {submitting ? "Saving…" : alreadyApplied ? "Save as Applied" : "Save to Wishlist"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
