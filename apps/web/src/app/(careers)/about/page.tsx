import type { Metadata } from "next";

import { AboutSection, JourneyCta, PhotoMosaic, StatsBand, Testimonials } from "@/components/careers/sections";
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
      <PageHeader
        eyebrow="About us"
        title="The people behind the trips"
        intro={`Meet the teams that build, plan and support journeys at ${company.name}.`}
        image="/photos/hero-planning-studio.jpg"
      />
      <AboutSection company={company} full />
      <StatsBand company={company} />
      <PhotoMosaic
        eyebrow="Inside Tripigo"
        title="Where trips begin"
        photos={[
          { src: "/photos/flatlay.webp", alt: "A travel journal, compass, map of India and photos on a desk", caption: "Every itinerary starts with a blank page and a good map." },
          { src: "/photos/banner-marina.webp", alt: "Fishing boats on the Chennai shore at sunrise", caption: "Chennai is home to our headquarters." },
          { src: "/photos/hero-tea-hills.jpg", alt: "An empty trail through the tea hills", caption: "We test the trips we sell, often on our own offsites." },
        ]}
      />
      <Testimonials testimonials={testimonials} locations={locations} />
      <JourneyCta company={company} />
    </>
  );
}
