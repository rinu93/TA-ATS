import type { MetadataRoute } from "next";

import { getJobs } from "@/lib/careers/data";
import { siteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const jobs = await getJobs();
  return [
    ...["", "/about", "/culture", "/locations", "/jobs"].map((path) => ({
      url: `${base}${path}`,
      changeFrequency: "weekly" as const,
    })),
    ...jobs.map((job) => ({
      url: `${base}/jobs/${job.slug}`,
      lastModified: job.published_at,
      changeFrequency: "daily" as const,
    })),
  ];
}
