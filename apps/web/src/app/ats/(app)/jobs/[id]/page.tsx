import { ClipboardCheck, ExternalLink, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Board, type BoardCardView } from "@/components/ats/board";
import { JobStatusControl } from "@/components/ats/job-status-control";
import { buttonClass, JobStatusBadge, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getBoard } from "@/lib/ats/data";
import { daysSince, formatDate } from "@/lib/ats/format";
import { canEditHiring } from "@/lib/ats/types";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Pipeline" };

export default function JobPipelinePage({ params, searchParams }: PageProps<"/ats/jobs/[id]">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <JobPipeline params={params} searchParams={searchParams} />
    </PageReveal>
  );
}

async function JobPipeline({ params, searchParams }: PageProps<"/ats/jobs/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [staff, board] = await Promise.all([getStaff(), getBoard(id)]);
  if (!board) notFound();
  const canEdit = canEditHiring(staff.role);

  const cards = toCardViews(board);
  const active = cards.filter((c) => c.status === "active").length;

  return (
    <>
      <PageHeader
        back={{ href: "/ats/jobs", label: "Jobs" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {board.job.title} <JobStatusBadge status={board.job.status} />
          </span>
        }
        description={`${active} active · ${cards.length} total`}
        actions={
          <>
            {board.job.status === "open" && (
              <Link href={`/jobs/${board.job.slug}`} target="_blank" className={buttonClass.ghost}>
                <ExternalLink aria-hidden className="size-4" /> Careers page
              </Link>
            )}
            <Link href={`/ats/jobs/${board.job.id}/kickoff`} className={buttonClass.secondary}>
              <ClipboardCheck aria-hidden className="size-4" /> Kick-off &amp; sign-off
            </Link>
            {canEdit && <JobStatusControl jobId={board.job.id} status={board.job.status} />}
            {canEdit && (
              <Link href={`/ats/jobs/${board.job.id}/edit`} className={buttonClass.secondary}>
                <Pencil aria-hidden className="size-4" /> Edit job
              </Link>
            )}
          </>
        }
      />
      {query.created === "1" && (
        <p role="status" className="mb-4 rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          Job created.{" "}
          {board.job.status === "open" ? "It's live on the careers site." : "It's a draft until you open it."}
        </p>
      )}
      <Board
        stages={board.stages}
        cards={cards}
        reasons={board.reasons}
        canEdit={canEdit}
        canSetMode={canEdit || staff.role === "scheduler"}
      />
    </>
  );
}

/** Days in stage and SLA flags are worked out on the server, once. */
function toCardViews(board: NonNullable<Awaited<ReturnType<typeof getBoard>>>, now = Date.now()): BoardCardView[] {
  const sla = new Map(board.stages.map((s) => [s.id, s.sla_days]));
  return board.cards.map((c) => {
    const days = daysSince(c.stage_entered_at, now);
    const limit = sla.get(c.stage_id);
    return {
      ...c,
      days_in_stage: days,
      overdue: c.status === "active" && Boolean(limit && days > limit),
      applied_label: formatDate(c.applied_at),
    };
  });
}
