import { Fragment, type ReactNode } from "react";

import {
  AboutSection,
  CultureGrid,
  Hero,
  HighlightsSection,
  JobsPreview,
  JourneyCta,
  LocationsGrid,
  PerksGrid,
  ProcessSection,
  StatsBand,
  Testimonials,
  TravelModes,
} from "@/components/careers/sections";
import {
  getCompany,
  getCultureValues,
  getJobs,
  getLocations,
  getPerks,
  getTestimonials,
} from "@/lib/careers/data";
import type { SiteSection } from "@/lib/careers/types";
import { PageTransition } from "@/components/transitions";

export default async function CareersHome() {
  const [company, values, perks, testimonials, locations, jobs] = await Promise.all([
    getCompany(),
    getCultureValues(),
    getPerks(),
    getTestimonials(),
    getLocations(),
    getJobs(),
  ]);
  const config = company.site_config;

  // Section order and visibility come from company_profile.site_config.sections.
  const sections: Record<SiteSection, ReactNode> = {
    about: <AboutSection company={company} />,
    stats: company.hero_image_url ? <StatsBand company={company} /> : null,
    culture: <CultureGrid values={values} heading={config.culture_heading} linkToPage />,
    perks: <PerksGrid perks={perks} />,
    testimonials: <Testimonials testimonials={testimonials} locations={locations} />,
    locations: (
      <LocationsGrid locations={locations} jobs={jobs} heading={config.locations_heading} linkToPage />
    ),
    jobs: <JobsPreview jobs={jobs} heading={config.jobs_heading} />,
    highlights: <HighlightsSection highlights={company.highlights} />,
    process: <ProcessSection steps={company.hiring_process} heading={config.process_heading} />,
  };

  return (
    <PageTransition>
      <>
        <Hero company={company} openRoles={jobs.length} />
        {config.sections.map((key) => (
          <Fragment key={key}>
            {key === "jobs" ? <JourneyCta company={company} /> : null}
            {key === "process" ? <TravelModes /> : null}
            {sections[key]}
          </Fragment>
        ))}
      </>
    </PageTransition>
  );
}
