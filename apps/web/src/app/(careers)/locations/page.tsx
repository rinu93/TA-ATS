import type { Metadata } from "next";

import { JourneyCta, LocationsGrid } from "@/components/careers/sections";
import { PageHeader } from "@/components/careers/primitives";
import { getCompany, getJobs, getLocations } from "@/lib/careers/data";
import { PageTransition } from "@/components/transitions";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const company = await getCompany();
  return { title: "Locations", description: `Where ${company.name} teams work, on-site, hybrid and remote.` };
}

export default async function LocationsPage() {
  const [company, locations, jobs] = await Promise.all([getCompany(), getLocations(), getJobs()]);
  const hq = locations.find((l) => l.is_headquarters);
  return (
    <PageTransition>
      <>
        <PageHeader
          eyebrow="Locations"
          title={company.site_config.locations_heading}
          image="/photos/banner-marina.webp"
          intro={
            hq
              ? `Headquartered in ${hq.name}, with teams across ${locations.filter((l) => !l.is_remote).length} hubs and remote roles in many countries.`
              : undefined
          }
        />
        <LocationsGrid locations={locations} jobs={jobs} heading="Our hubs" />
        <JourneyCta company={company} />
      </>
    </PageTransition>
  );
}
