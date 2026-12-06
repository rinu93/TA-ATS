import Link from "next/link";

import type { CompanyProfile } from "@/lib/careers/types";
import { NAV_LINKS } from "@/lib/site";

import { BrandMark } from "./brand-mark";
import { TransitBand } from "./transport";

const NETWORK_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  x: "X",
  instagram: "Instagram",
  youtube: "YouTube",
  github: "GitHub",
  glassdoor: "Glassdoor",
  facebook: "Facebook",
  website: "Website",
};

export function SiteFooter({ company }: { company: CompanyProfile }) {
  const { site_config: config } = company;
  return (
    <footer className="relative mt-24">
      <TransitBand />
      <div className="glass-card border-x-0 border-b-0">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[2fr_1fr_1fr]">
        <div className="max-w-md">
          <p className="font-heading flex items-center gap-2 text-lg font-semibold">
            <BrandMark className="size-8" />
            {company.name}
          </p>
          {company.mission ? <p className="mt-2 text-sm text-muted">{company.mission}</p> : null}
          {config.equal_opportunity_statement ? (
            <p className="mt-6 text-xs leading-relaxed text-muted">
              {config.equal_opportunity_statement}
            </p>
          ) : null}
        </div>
        <nav aria-label="Footer">
          <p className="text-sm font-semibold">Explore</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
            {config.privacy_notice_url ? (
              <li>
                <Link href={config.privacy_notice_url} className="hover:text-ink">
                  Candidate privacy notice
                </Link>
              </li>
            ) : null}
          </ul>
        </nav>
        {company.social_links.length || company.website_url ? (
          <div>
            <p className="text-sm font-semibold">Elsewhere</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {company.website_url ? (
                <li>
                  <a href={company.website_url} className="hover:text-ink">
                    Company website
                  </a>
                </li>
              ) : null}
              {company.social_links.map((s) => (
                <li key={s.url}>
                  <a href={s.url} rel="noopener noreferrer" target="_blank" className="hover:text-ink">
                    {NETWORK_LABELS[s.network] ?? s.network}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-5 py-5 text-xs text-muted sm:px-8">
          © {company.legal_name ?? company.name}
        </p>
      </div>
      </div>
    </footer>
  );
}
