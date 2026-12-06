import Link from "next/link";

import type { CompanyProfile } from "@/lib/careers/types";
import { NAV_LINKS } from "@/lib/site";

import { MobileNav } from "./mobile-nav";

export function Logo({ company }: { company: CompanyProfile }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
      {company.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- logos may be SVGs on any host
        <img src={company.logo_url} alt="" width={32} height={32} className="size-8" />
      ) : null}
      <span className="font-heading text-xl">{company.name}</span>
      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-strong">
        Careers
      </span>
    </Link>
  );
}

export function SiteHeader({ company }: { company: CompanyProfile }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo company={company} />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-brand-soft hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/jobs"
            className="ml-3 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition hover:opacity-90"
          >
            {company.site_config.hero_cta_label}
          </Link>
        </nav>
        <MobileNav ctaLabel={company.site_config.hero_cta_label} />
      </div>
    </header>
  );
}
