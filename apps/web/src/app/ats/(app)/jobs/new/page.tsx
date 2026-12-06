import type { Metadata } from "next";
import { Suspense } from "react";

import { JobForm } from "@/components/ats/job-form";
import { PageHeader, PageSkeleton } from "@/components/ats/ui";
import { requireRole } from "@/lib/ats/auth";
import { getJobFormOptions } from "@/lib/ats/data";

export const metadata: Metadata = { title: "New job" };

export default function NewJobPage() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="New job" description="Save as a draft, or open it to publish on the careers site." back={{ href: "/ats/jobs", label: "Jobs" }} />
      <Suspense fallback={<PageSkeleton />}>
        <NewJob />
      </Suspense>
    </div>
  );
}

async function NewJob() {
  await requireRole("admin", "recruiter");
  const options = await getJobFormOptions();
  return <JobForm jobId={null} initial={{}} options={options} />;
}
