import type { Metadata } from "next";

import { AboutSection, StatsBand, Testimonials } from "@/components/careers/sections";
import { PageHeader } from "@/components/careers/primitives";
import { getCompany, getLocations, getTestimonials } from "@/lib/careers/data";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const company = await getCompany();
  return { title: `About ${company.name}`, description: company.mission ?? undefined };
}

export default async function AboutPage() {
  const [company, testimonials, locations] = await Promise.all([
    getCompany(),
    getTestimonials(),
    getLocations(),
  ]);
  return (
    <>
      <PageHeader eyebrow="About us" title={company.tagline ?? `About ${company.name}`} />
      <AboutSection company={company} full />
      <StatsBand company={company} />
      <Testimonials testimonials={testimonials} locations={locations} />
    </>
  );
}
