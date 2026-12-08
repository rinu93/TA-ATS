import { ArrowRight, Briefcase, Clock, MapPin, Wallet } from "lucide-react";
import Link from "next/link";

import {
  EMPLOYMENT_TYPE_LABELS,
  WORKPLACE_TYPE_LABELS,
  formatLocations,
  formatSalary,
} from "@/lib/careers/format";
import type { CareersJob } from "@/lib/careers/types";
import { NAV_FORWARD, SharedText } from "@/components/transitions";

export function JobMeta({ job, showSalary = true }: { job: CareersJob; showSalary?: boolean }) {
  const salary = showSalary ? formatSalary(job) : null;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
      <li className="inline-flex items-center gap-1.5">
        <MapPin aria-hidden className="size-4" />
        {formatLocations(job.locations)}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <Briefcase aria-hidden className="size-4" />
        {WORKPLACE_TYPE_LABELS[job.workplace_type]}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <Clock aria-hidden className="size-4" />
        {EMPLOYMENT_TYPE_LABELS[job.employment_type]}
      </li>
      {salary ? (
        <li className="inline-flex items-center gap-1.5">
          <Wallet aria-hidden className="size-4" />
          {salary}
        </li>
      ) : null}
    </ul>
  );
}

export function JobCard({ job }: { job: CareersJob }) {
  return (
    <li>
      <Link
        href={`/jobs/${job.slug}`}
        prefetch
        transitionTypes={NAV_FORWARD}
        className="glass-card glass-hover group flex items-center gap-6 rounded-2xl p-6"
      >
        <div className="min-w-0 flex-1">
          {job.department ? (
            <p className="text-xs font-semibold tracking-wide text-brand-strong uppercase">
              {job.department.name}
            </p>
          ) : null}
          <SharedText name={`job-title-${job.slug}`}>
            <h3 className="mt-1 text-lg font-semibold text-balance group-hover:text-brand-strong">{job.title}</h3>
          </SharedText>
          <div className="mt-3">
            <JobMeta job={job} />
          </div>
        </div>
        <ArrowRight
          aria-hidden
          className="size-5 shrink-0 text-muted transition group-hover:translate-x-1 group-hover:text-brand"
        />
      </Link>
    </li>
  );
}

export function JobList({ jobs }: { jobs: CareersJob[] }) {
  return (
    <ul className="reveal-stagger space-y-3">
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </ul>
  );
}
