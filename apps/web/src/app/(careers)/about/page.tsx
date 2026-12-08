import type { Metadata } from "next";

import { AboutSection, JourneyCta, PhotoMosaic, StatsBand, Testimonials } from "@/components/careers/sections";
import { PageHeader } from "@/components/careers/primitives";
import { getCompany, getLocations, getTestimonials } from "@/lib/careers/data";
import { PageTransition } from "@/components/transitions";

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
    <PageTransition>
      <>
        <PageHeader eyebrow="About us" title={company.tagline ?? `About ${company.name}`} image="/photos/banner-office.webp" />
        <AboutSection company={company} full />
        <StatsBand company={company} />
        <PhotoMosaic
          eyebrow="Inside Tripigo"
          title="Where trips begin"
          photos={[
            { src: "/photos/flatlay.webp", alt: "A travel journal, compass, map of India and photos on a desk", caption: "Every itinerary starts with a blank page and a good map." },
            { src: "/photos/team-whiteboard.webp", alt: "A team planning a trip at a whiteboard", caption: "Product, catalog and travel experts plan side by side." },
            { src: "/photos/culture-trek.webp", alt: "A team walking through tea gardens at sunrise", caption: "We test the trips we sell, often on our own offsites." },
          ]}
        />
        <Testimonials testimonials={testimonials} locations={locations} />
        <JourneyCta company={company} />
      </>
    </PageTransition>
  );
}
