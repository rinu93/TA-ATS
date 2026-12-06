import type { Metadata } from "next";

import { CultureGrid, PerksGrid, Testimonials } from "@/components/careers/sections";
import { PageHeader } from "@/components/careers/primitives";
import { getCompany, getCultureValues, getLocations, getPerks, getTestimonials } from "@/lib/careers/data";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const company = await getCompany();
  return {
    title: "Culture & benefits",
    description: `How we work at ${company.name}, and how we look after our people.`,
  };
}

export default async function CulturePage() {
  const [company, values, perks, testimonials, locations] = await Promise.all([
    getCompany(),
    getCultureValues(),
    getPerks(),
    getTestimonials(),
    getLocations(),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Culture"
        title={`Life at ${company.name}`}
        intro="What we value, how we work together, and how we support each other."
      />
      <CultureGrid values={values} heading={company.site_config.culture_heading} />
      <PerksGrid perks={perks} />
      <Testimonials testimonials={testimonials} locations={locations} />
    </>
  );
}
