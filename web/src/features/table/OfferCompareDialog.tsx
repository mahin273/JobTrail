import type { ApplicationSummary } from "@jobtrail/contracts";
import { Scale } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../components/ui/badge.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table.js";
import { formatShortDate } from "../../lib/dates.js";

function annualizeAmount(amount: number, period: ApplicationSummary["salary_period"]): number | null {
  if (period === "year") return amount;
  if (period === "month") return amount * 12;
  if (period === "hour") return amount * 2080;
  return null;
}

function formatNormalizedAnnual(app: ApplicationSummary): string {
  if (app.salary_min == null && app.salary_max == null) return "—";
  const cur = app.salary_currency || "";
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const minAnn = app.salary_min != null ? annualizeAmount(app.salary_min, app.salary_period) : null;
  const maxAnn = app.salary_max != null ? annualizeAmount(app.salary_max, app.salary_period) : null;

  if (minAnn == null && maxAnn == null) {
    const rawMin = app.salary_min != null ? fmt(app.salary_min) : "?";
    const rawMax = app.salary_max != null ? fmt(app.salary_max) : "?";
    return `${cur} ${rawMin}–${rawMax}`.trim();
  }
  if (minAnn != null && maxAnn != null) {
    return `${cur} ${fmt(minAnn)}–${fmt(maxAnn)} / yr`.trim();
  }
  const single = minAnn ?? maxAnn!;
  return `${cur} ${fmt(single)} / yr`.trim();
}

export function OfferCompareDialog({
  open,
  onClose,
  offers,
}: {
  open: boolean;
  onClose: () => void;
  offers: ApplicationSummary[];
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader className="border-b border-zinc-800 pb-3">
          <DialogTitle className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-emerald-400" />
            Compare offers ({offers.length})
          </DialogTitle>
          <DialogDescription>
            Side-by-side terms for active offers. Monthly (×12) and hourly (×2,080) ranges are
            annualized in each offer&apos;s stated currency.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Company &amp; Role</TableHead>
                <TableHead>Stated Comp</TableHead>
                <TableHead>Annualized</TableHead>
                <TableHead>Work Mode</TableHead>
                <TableHead>Deadline</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.map((app) => (
                <TableRow key={app.id}>
                  <TableCell>
                    <Link
                      to={`/applications/${app.id}`}
                      onClick={onClose}
                      className="font-medium text-zinc-100 hover:underline"
                    >
                      {app.company_name_snapshot}
                    </Link>
                    <div className="text-xs text-zinc-400">{app.title}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-zinc-300">
                    {app.salary_min != null || app.salary_max != null
                      ? `${app.salary_currency ?? ""} ${app.salary_min ?? "?"}–${app.salary_max ?? "?"}/${app.salary_period ?? "?"}`.trim()
                      : "—"}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-emerald-300">
                    {formatNormalizedAnnual(app)}
                  </TableCell>
                  <TableCell className="text-xs text-zinc-300">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {app.work_mode ? <Badge variant="secondary">{app.work_mode}</Badge> : "—"}
                      {app.location && <span className="text-zinc-400">{app.location}</span>}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-zinc-400">
                    {formatShortDate(app.deadline_on)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
