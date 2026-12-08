import { CheckCircle2, CircleDashed } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { TatBadge, TatTrack, tatSummary } from "@/components/ats/tat";
import { EmptyState, JobStatusBadge, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { listRequisitions } from "@/lib/ats/data";
import { formatDate } from "@/lib/ats/format";
import type { RequisitionTat, TatStatus } from "@/lib/ats/types";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Requisitions" };

const ORDER: TatStatus[] = ["delayed", "at_risk", "awaiting_signoff", "on_track", "no_target", "missed", "met"];

export default function RequisitionsPage() {
  return (
    <>
      <PageHeader
        title="Requisitions"
        description="Every req against its Expected TAT, counted from the req open date."
      />
      <PageReveal fallback={<PageSkeleton />}>
        <Requisitions />
      </PageReveal>
    </>
  );
}

async function Requisitions() {
  const reqs = await listRequisitions();
  const live = reqs.filter((r) => r.status !== "closed" && r.status !== "archived");
  const done = reqs.filter((r) => r.status === "closed" || r.status === "archived");
  const count = (s: TatStatus) => live.filter((r) => r.tat_status === s).length;
  const tiles = [
    { label: "On track", value: count("on_track"), className: "text-success" },
    { label: "At risk", value: count("at_risk"), className: "text-warning" },
    { label: "Delayed", value: count("delayed"), className: "text-danger" },
    { label: "Awaiting sign-off", value: count("awaiting_signoff"), className: "text-accent" },
  ];
  const sorted = [...live].sort(
    (a, b) => ORDER.indexOf(a.tat_status) - ORDER.indexOf(b.tat_status) || b.days_elapsed - a.days_elapsed,
  );

  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="glass rounded-2xl p-4">
            <dt className="text-xs font-medium text-muted">{t.label}</dt>
            <dd className={`mt-1 text-3xl font-semibold tabular-nums ${t.className}`}>{t.value}</dd>
          </div>
        ))}
      </dl>
      {sorted.length === 0 ? (
        <EmptyState title="No open requisitions">Create a job to start a requisition.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {sorted.map((r) => (
            <ReqRow key={r.job_id} req={r} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-ink">
            Closed requisitions ({done.length})
          </summary>
          <ul className="mt-3 space-y-3">
            {done.map((r) => (
              <ReqRow key={r.job_id} req={r} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function ReqRow({ req }: { req: RequisitionTat }) {
  const pipeline = [
    { label: "Applied", value: req.at_applied },
    { label: "Screening", value: req.at_screening },
    { label: "Interview", value: req.at_interview },
    { label: "Offer", value: req.at_offer },
    { label: "Joined", value: req.hired },
  ];
  return (
    <li className="glass grid gap-4 rounded-2xl p-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,15rem)] lg:items-center">
      <div className="min-w-0">
        <p className="font-mono text-[11px] tracking-wider text-brand">{req.requisition_code ?? "No req code"}</p>
        <Link href={`/ats/jobs/${req.job_id}`} transitionTypes={NAV_FORWARD} className="block truncate font-semibold hover:underline">
          {req.title}
        </Link>
        <p className="truncate text-xs text-muted">
          {[req.department, req.hiring_manager && `HM ${req.hiring_manager}`, req.recruiter && `TA ${req.recruiter}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="min-w-0">
        <TatTrack req={req} />
        <p className="mt-1 text-xs text-muted">
          Opened {formatDate(req.opened_at)}
          {req.target_close_date && <> · target {formatDate(req.target_close_date)}</>} · {tatSummary(req)}
        </p>
      </div>
      <div className="flex flex-col gap-2 lg:items-end">
        <div className="flex flex-wrap items-center gap-2">
          <TatBadge status={req.tat_status} />
          {req.status !== "open" && <JobStatusBadge status={req.status} />}
        </div>
        <Link
          href={`/ats/jobs/${req.job_id}/kickoff`}
          className="flex items-center gap-3 text-xs text-muted hover:text-ink"
        >
          <span className="flex items-center gap-1">
            {req.kickoff_held ? (
              <CheckCircle2 aria-hidden className="size-3.5 text-success" />
            ) : (
              <CircleDashed aria-hidden className="size-3.5" />
            )}
            Kick-off
          </span>
          {req.signoffs_total > 0 && (
            <span>
              Sign-off {req.signoffs_approved}/{req.signoffs_total}
              {req.signoffs_declined > 0 && <span className="text-danger"> · {req.signoffs_declined} declined</span>}
            </span>
          )}
        </Link>
        <p className="text-xs text-muted tabular-nums" aria-label="Pipeline">
          {pipeline.map((p, i) => (
            <span key={p.label}>
              {i > 0 && " · "}
              {p.label} {p.value}
            </span>
          ))}
        </p>
      </div>
    </li>
  );
}
