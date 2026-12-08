import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApplyForm } from "@/components/careers/apply-form";
import { JobMeta } from "@/components/careers/jobs";
import { Container, Markdown, Pill } from "@/components/careers/primitives";
import { getCompany, getJob, getLocations } from "@/lib/careers/data";
import {
  EMPLOYMENT_TYPE_LABELS,
  EXPERIENCE_LEVEL_LABELS,
  formatDate,
  formatSalary,
} from "@/lib/careers/format";
import type { CareersJob, CompanyProfile } from "@/lib/careers/types";
import { siteUrl } from "@/lib/site";
import { NAV_BACK, PageTransition, Reveal, SharedText } from "@/components/transitions";

export async function generateMetadata({ params }: PageProps<"/jobs/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [job, company] = await Promise.all([getJob(slug), getCompany()]);
  if (!job) return { title: "Role not found" };
  const description = job.summary ?? `${job.title} at ${company.name}`;
  return {
    title: job.title,
    description,
    alternates: { canonical: `/jobs/${job.slug}` },
    openGraph: { title: `${job.title} at ${company.name}`, description, type: "article" },
  };
}

export default function JobPage({ params }: PageProps<"/jobs/[slug]">) {
  return (
    <PageTransition>
      <Reveal fallback={<JobSkeleton />}>
        <JobDetail params={params} />
      </Reveal>
    </PageTransition>
  );
}

const EMPLOYMENT_SCHEMA: Record<CareersJob["employment_type"], string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  internship: "INTERN",
  temporary: "TEMPORARY",
};

/** schema.org JobPosting, so roles can appear in Google for Jobs. */
function jobPostingJsonLd(job: CareersJob, company: CompanyProfile) {
  const onsite = job.locations.filter((l) => !l.is_remote);
  const remote = job.locations.filter((l) => l.is_remote);
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description_md,
    datePosted: job.published_at,
    ...(job.closes_at ? { validThrough: job.closes_at } : {}),
    employmentType: EMPLOYMENT_SCHEMA[job.employment_type],
    hiringOrganization: {
      "@type": "Organization",
      name: company.legal_name ?? company.name,
      ...(company.website_url ? { sameAs: company.website_url } : {}),
      ...(company.logo_url ? { logo: new URL(company.logo_url, siteUrl()).toString() } : {}),
    },
    url: `${siteUrl()}/jobs/${job.slug}`,
    ...(onsite.length
      ? {
          jobLocation: onsite.map((l) => ({
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              addressLocality: l.city ?? l.name,
              ...(l.region ? { addressRegion: l.region } : {}),
              addressCountry: l.country,
            },
          })),
        }
      : {}),
    ...(job.workplace_type === "remote" || remote.length ? { jobLocationType: "TELECOMMUTE" } : {}),
    ...(job.salary_min != null && job.salary_currency
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: job.salary_currency,
            value: {
              "@type": "QuantitativeValue",
              minValue: job.salary_min,
              ...(job.salary_max != null ? { maxValue: job.salary_max } : {}),
              unitText: (job.salary_period ?? "year").toUpperCase(),
            },
          },
        }
      : {}),
  };
}

async function JobDetail({ params }: Pick<PageProps<"/jobs/[slug]">, "params">) {
  const { slug } = await params;
  const [job, company] = await Promise.all([getJob(slug), getCompany()]);
  if (!job) notFound();
  const locations = await getLocations();

  const salary = formatSalary(job);
  const photo =
    job.locations.map((l) => locations.find((x) => x.id === l.id)?.image_url).find(Boolean) ??
    "/photos/banner-airport.webp";
  const jsonLd = JSON.stringify(jobPostingJsonLd(job, company)).replace(/</g, "\\u003c");

  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <div className="relative isolate overflow-hidden border-b border-line bg-[#05070c]">
        {/* eslint-disable-next-line @next/next/no-img-element -- content-managed photo */}
        <img src={photo} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/70 to-black/20" />
        <Container className="py-14 sm:py-20">
          <Link
            href="/jobs"
            transitionTypes={NAV_BACK}
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong"
          >
            <ArrowLeft aria-hidden className="size-4" /> All roles
          </Link>
          {job.department ? (
            <p className="mt-6 text-sm font-semibold tracking-wide text-brand-strong uppercase">
              {job.department.name}
            </p>
          ) : null}
          <SharedText name={`job-title-${job.slug}`}>
            <h1 className="font-heading mt-2 max-w-3xl text-4xl font-semibold text-balance sm:text-5xl">{job.title}</h1>
          </SharedText>
          <div className="mt-5">
            <JobMeta job={job} />
          </div>
          <a
            href="#apply"
            className="mt-8 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground shadow-sm transition hover:opacity-90"
          >
            Apply for this role
          </a>
        </Container>
      </div>

      <Container className="grid gap-12 py-12 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          {job.summary ? <p className="font-heading text-2xl leading-snug">{job.summary}</p> : null}
          <Markdown className="mt-6">{job.description_md}</Markdown>

          <section id="apply" aria-labelledby="apply-heading" className="mt-16 scroll-mt-24 border-t border-line pt-12">
            <h2 id="apply-heading" className="font-heading text-3xl font-semibold">
              Apply for {job.title}
            </h2>
            <p className="mt-2 text-muted">It takes about 5 minutes. Fields marked * are required.</p>
            <div className="mt-8">
              <ApplyForm
                job={job}
                companyName={company.name}
                privacyUrl={company.site_config.privacy_notice_url}
              />
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <dl className="space-y-4 glass-card rounded-2xl p-6 text-sm">
            <div>
              <dt className="text-muted">Locations</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {job.locations.map((l) => (
                  <Pill key={l.id}>{l.is_remote ? `Remote${l.country !== "Worldwide" ? `, ${l.country}` : ""}` : l.name}</Pill>
                ))}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Job type</dt>
              <dd className="mt-1 font-medium">{EMPLOYMENT_TYPE_LABELS[job.employment_type]}</dd>
            </div>
            {job.experience_level ? (
              <div>
                <dt className="text-muted">Level</dt>
                <dd className="mt-1 font-medium">{EXPERIENCE_LEVEL_LABELS[job.experience_level]}</dd>
              </div>
            ) : null}
            {salary ? (
              <div>
                <dt className="text-muted">Salary</dt>
                <dd className="mt-1 font-medium">{salary}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted">Posted</dt>
              <dd className="mt-1 font-medium">{formatDate(job.published_at)}</dd>
            </div>
            {job.closes_at ? (
              <div>
                <dt className="text-muted">Applications close</dt>
                <dd className="mt-1 font-medium">{formatDate(job.closes_at)}</dd>
              </div>
            ) : null}
          </dl>
        </aside>
      </Container>
    </article>
  );
}

function JobSkeleton() {
  return (
    <div aria-busy className="animate-pulse">
      <div className="border-b border-line bg-brand-soft">
        <Container className="space-y-4 py-16">
          <div className="h-4 w-24 rounded bg-line" />
          <div className="h-10 w-2/3 rounded bg-line" />
          <div className="h-4 w-1/2 rounded bg-line" />
        </Container>
      </div>
      <Container className="space-y-3 py-12">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-4 rounded bg-line" style={{ width: `${90 - i * 8}%` }} />
        ))}
      </Container>
    </div>
  );
}
