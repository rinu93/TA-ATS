/** Public base URL of the careers site, used for canonical URLs, sitemap and JSON-LD. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export const NAV_LINKS = [
  { href: "/about", label: "About" },
  { href: "/culture", label: "Culture" },
  { href: "/locations", label: "Locations" },
  { href: "/jobs", label: "Jobs" },
] as const;
