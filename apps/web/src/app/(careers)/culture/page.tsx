import type { Metadata } from "next";

import { CultureGrid, JourneyCta, PerksGrid, PhotoMosaic, Testimonials, TravelModes } from "@/components/careers/sections";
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
        image="/photos/hero-tea-hills.jpg"
      />
      <CultureGrid values={values} heading={company.site_config.culture_heading} />
      <PerksGrid perks={perks} />
      <PhotoMosaic
        eyebrow="A day with us"
        title="Work that feels like a journey"
        photos={[
          { src: "/photos/hero-planning-desk.jpg", alt: "A travel map, camera and compass spread across a desk", caption: "The details that make a trip work." },
          { src: "/photos/hero-planning-studio.jpg", alt: "A sunlit workspace decorated with maps", caption: "At our Chennai HQ, maps are always close at hand." },
          { src: "/photos/flatlay.webp", alt: "Travel journal and compass on a desk", caption: "Learning budgets and staff travel rates to explore more." },
        ]}
      />
      <TravelModes />
      <Testimonials testimonials={testimonials} locations={locations} />
      <JourneyCta company={company} />
    </>
  );
}
