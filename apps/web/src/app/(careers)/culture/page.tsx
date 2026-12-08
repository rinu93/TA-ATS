import type { Metadata } from "next";

import { CultureGrid, JourneyCta, PerksGrid, PhotoMosaic, Testimonials, TravelModes } from "@/components/careers/sections";
import { PageHeader } from "@/components/careers/primitives";
import { getCompany, getCultureValues, getLocations, getPerks, getTestimonials } from "@/lib/careers/data";
import { PageTransition } from "@/components/transitions";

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
    <PageTransition>
      <>
        <PageHeader
          eyebrow="Culture"
          title={`Life at ${company.name}`}
          intro="What we value, how we work together, and how we support each other."
          image="/photos/culture-trek.webp"
        />
        <CultureGrid values={values} heading={company.site_config.culture_heading} />
        <PerksGrid perks={perks} />
        <PhotoMosaic
          eyebrow="A day with us"
          title="Work that feels like a journey"
          photos={[
            { src: "/photos/team-whiteboard.webp", alt: "Colleagues laughing at a whiteboard covered in trip plans", caption: "Stand-ups that end in a plan, not a meeting." },
            { src: "/photos/banner-office.webp", alt: "A warm office with a world map on the wall", caption: "Our Chennai HQ: maps on the walls, filter coffee on the desks." },
            { src: "/photos/flatlay.webp", alt: "Travel journal and compass on a desk", caption: "Learning budgets and staff travel rates to explore more." },
          ]}
        />
        <TravelModes />
        <Testimonials testimonials={testimonials} locations={locations} />
        <JourneyCta company={company} />
      </>
    </PageTransition>
  );
}
