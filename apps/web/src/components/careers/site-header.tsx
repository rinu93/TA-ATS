import Link from "next/link";

import type { CompanyProfile } from "@/lib/careers/types";
import { NAV_LINKS } from "@/lib/site";

import { BrandMark } from "./brand-mark";
import { MobileNav } from "./mobile-nav";
import { CareersNavLink } from "./nav-link";

export function Logo({ company }: { company: CompanyProfile }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
      {/* The animated mark is the default logo; a content-managed logo elsewhere still wins. */}
      {company.logo_url && company.logo_url !== "/brand/logo.svg" ? (
        // eslint-disable-next-line @next/next/no-img-element -- logos may be SVGs on any host
        <img src={company.logo_url} alt="" width={32} height={32} className="size-8" />
      ) : (
        <BrandMark className="size-9" />
      )}
      <span className="font-heading text-xl">{company.name}</span>
      <span className="glass-card rounded-full px-2 py-0.5 text-xs font-medium text-brand-strong">
        Careers
      </span>
    </Link>
  );
}

export function SiteHeader({ company }: { company: CompanyProfile }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-paper/55 shadow-[0_10px_30px_-20px_rgb(0_0_0/0.7)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo company={company} />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
            <CareersNavLink
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-brand-soft hover:text-ink"
            >
              {link.label}
            </CareersNavLink>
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
