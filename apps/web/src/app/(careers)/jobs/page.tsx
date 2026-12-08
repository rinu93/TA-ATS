import type { Metadata } from "next";
import { Suspense } from "react";

import { JobBoard } from "@/components/careers/job-board";
import { JobList } from "@/components/careers/jobs";
import { Container, PageHeader } from "@/components/careers/primitives";
import { getCompany, getDepartments, getJobs, getLocations } from "@/lib/careers/data";
import { PageTransition } from "@/components/transitions";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const company = await getCompany();
  return {
    title: "Open roles",
    description: `Browse open jobs at ${company.name} across every team and location.`,
  };
}

export default async function JobsPage() {
  const [company, jobs, departments, locations] = await Promise.all([
    getCompany(),
    getJobs(),
    getDepartments(),
    getLocations(),
  ]);
  return (
    <PageTransition>
      <>
        <PageHeader
          eyebrow="Careers"
          title={company.site_config.jobs_heading}
          image="/photos/banner-airport.webp"
          intro={`${jobs.length} open ${jobs.length === 1 ? "role" : "roles"} across ${company.name}. Don't see the perfect fit? New roles open often, so check back soon.`}
        />
        <Container className="py-12">
          {/* Filters read the URL, so they render at request time. The static
              fallback lists every job, so the page is useful before JS loads. */}
          <Suspense fallback={<JobList jobs={jobs} />}>
            <JobBoard jobs={jobs} departments={departments} locations={locations} />
          </Suspense>
        </Container>
      </>
    </PageTransition>
  );
}
