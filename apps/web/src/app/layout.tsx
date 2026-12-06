import type { Metadata } from "next";
import { Fraunces, Geist } from "next/font/google";
import type { CSSProperties } from "react";

import { SiteFooter } from "@/components/careers/site-footer";
import { SiteHeader } from "@/components/careers/site-header";
import { getCompany } from "@/lib/careers/data";
import { siteUrl } from "@/lib/site";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const company = await getCompany();
  const description =
    company.site_config.seo_description ?? company.tagline ?? `Careers at ${company.name}`;
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `Careers at ${company.name}`, template: `%s | ${company.name} Careers` },
    description,
    openGraph: { type: "website", siteName: `${company.name} Careers`, description },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const company = await getCompany();
  const { brand } = company;
  // Every colour comes from content (company_profile.brand), validated for
  // contrast by `ta-data validate` before it can be published.
  const style = {
    "--brand": brand.primary,
    "--brand-foreground": brand.primary_foreground,
    "--accent": brand.accent,
    "--paper": brand.background,
    "--surface": brand.surface,
    "--ink": brand.text,
    "--muted": brand.muted,
    "--line": brand.border,
    "--heading-font": brand.heading_font === "serif" ? "var(--font-fraunces)" : "var(--font-geist-sans)",
  } as CSSProperties;

  return (
    <html
      lang="en"
      data-theme={brand.mode}
      style={style}
      className={`${geistSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <head>
        <meta name="theme-color" content={brand.background} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        >
          Skip to content
        </a>
        <SiteHeader company={company} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter company={company} />
      </body>
    </html>
  );
}
