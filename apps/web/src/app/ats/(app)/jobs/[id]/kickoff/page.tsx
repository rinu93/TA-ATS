import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { KickoffForm, SignoffPanel } from "@/components/ats/kickoff";
import { JobStatusBadge, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getKickoff } from "@/lib/ats/data";
import { formatDate, isoToZoned } from "@/lib/ats/format";
import { canEditHiring } from "@/lib/ats/types";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Kick-off & sign-off" };

export default function KickoffPage({ params }: PageProps<"/ats/jobs/[id]/kickoff">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Kickoff params={params} />
    </PageReveal>
  );
}

async function Kickoff({ params }: Pick<PageProps<"/ats/jobs/[id]/kickoff">, "params">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [staff, page] = await Promise.all([getStaff(), getKickoff(id)]);
  if (!page) notFound();
  const { job, kickoff, signoffs, staff: people } = page;
  const canEdit = canEditHiring(staff.role);

  return (
    <>
      <PageHeader
        back={{ href: `/ats/jobs/${job.id}`, label: job.title }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Kick-off &amp; hiring sign-off <JobStatusBadge status={job.status} />
          </span>
        }
        description={
          <>
            {job.requisition_code && <span className="font-mono text-brand">{job.requisition_code} · </span>}
            Opened {formatDate(job.opened_at)}
            {job.target_close_date && <> · target close {formatDate(job.target_close_date)}</>}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <KickoffForm
          jobId={job.id}
          canEdit={canEdit}
          initial={{
            meeting_at: isoToZoned(kickoff?.meeting_at),
            meeting_location: kickoff?.meeting_location ?? "",
            attendees: kickoff?.attendees ?? "",
            must_haves: (kickoff?.must_haves ?? []).join("\n"),
            nice_to_haves: (kickoff?.nice_to_haves ?? []).join("\n"),
            sourcing_plan: kickoff?.sourcing_plan ?? "",
            notes: kickoff?.notes ?? "",
            held: Boolean(kickoff?.held_at),
            held_label: kickoff?.held_at ? formatDate(kickoff.held_at) : null,
            expected_tat_days: job.expected_tat_days,
          }}
        />
        <SignoffPanel
          jobId={job.id}
          jobStatus={job.status}
          canEdit={canEdit}
          me={staff.id}
          signoffs={signoffs.map((s) => ({ ...s, decided_label: s.decided_at ? formatDate(s.decided_at) : null }))}
          people={people}
          hiringManagerId={job.hiring_manager_id}
        />
      </div>
    </>
  );
}
