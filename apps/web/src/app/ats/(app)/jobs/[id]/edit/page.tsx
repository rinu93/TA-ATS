import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { JobForm } from "@/components/ats/job-form";
import { PageHeader, PageSkeleton } from "@/components/ats/ui";
import { requireRole } from "@/lib/ats/auth";
import { getJobForEdit, getJobFormOptions } from "@/lib/ats/data";

export const metadata: Metadata = { title: "Edit job" };

export default function EditJobPage({ params }: PageProps<"/ats/jobs/[id]/edit">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<PageSkeleton />}>
        <EditJob params={params} />
      </Suspense>
    </div>
  );
}

async function EditJob({ params }: Pick<PageProps<"/ats/jobs/[id]/edit">, "params">) {
  const { id } = await params;
  await requireRole("admin", "recruiter");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [job, options] = await Promise.all([getJobForEdit(id), getJobFormOptions()]);
  if (!job) notFound();
  return (
    <>
      <PageHeader title={`Edit: ${job.title}`} back={{ href: `/ats/jobs/${id}`, label: "Back to pipeline" }} />
      <JobForm jobId={id} initial={job} options={options} />
    </>
  );
}
