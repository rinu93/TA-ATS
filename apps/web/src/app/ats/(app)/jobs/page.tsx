import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonClass, EmptyState, JobStatusBadge, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { listJobs } from "@/lib/ats/data";
import { ago, formatDate } from "@/lib/ats/format";
import { canEditHiring, type JobStatus } from "@/lib/ats/types";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Jobs" };

const GROUPS: { title: string; statuses: JobStatus[] }[] = [
  { title: "Open", statuses: ["open"] },
  { title: "Drafts and on hold", statuses: ["draft", "on_hold"] },
  { title: "Closed", statuses: ["closed", "archived"] },
];

export default function JobsPage() {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Jobs />
    </PageReveal>
  );
}

async function Jobs() {
  const [staff, jobs] = await Promise.all([getStaff(), listJobs()]);
  return (
    <>
      <PageHeader
        title="Jobs"
        description={`${jobs.filter((j) => j.status === "open").length} open of ${jobs.length}`}
        actions={
          canEditHiring(staff.role) && (
            <Link href="/ats/jobs/new" className={buttonClass.primary}>
              <Plus aria-hidden className="size-4" /> New job
            </Link>
          )
        }
      />
      {jobs.length === 0 && <EmptyState title="No jobs yet">Create a job to start hiring.</EmptyState>}
      <div className="space-y-8">
        {GROUPS.map((group) => {
          const rows = jobs.filter((j) => group.statuses.includes(j.status));
          if (rows.length === 0) return null;
          return (
            <section key={group.title}>
              <h2 className="mb-2 text-sm font-semibold text-muted">
                {group.title} <span className="font-normal">({rows.length})</span>
              </h2>
              <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="border-b border-line text-left text-xs text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">Job</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Active</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">New (7d)</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Total</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Closes</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((job) => (
                      <tr key={job.id} className="hover:bg-raised">
                        <td className="px-4 py-3">
                          <Link href={`/ats/jobs/${job.id}`} transitionTypes={NAV_FORWARD} className="font-medium hover:underline">
                            {job.title}
                          </Link>
                          <p className="text-xs text-muted">
                            {[job.department, job.locations.join(", ")].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <JobStatusBadge status={job.status} />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{job.active}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {job.new_this_week > 0 ? (
                            <span className="font-semibold text-brand">{job.new_this_week}</span>
                          ) : (
                            <span className="text-muted">0</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-muted tabular-nums">{job.total}</td>
                        <td className="px-4 py-3 text-muted">{formatDate(job.closes_at)}</td>
                        <td className="px-4 py-3 text-muted">{ago(job.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
