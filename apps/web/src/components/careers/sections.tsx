import { ArrowRight, Building2, Clock, Globe, MapPin, Quote } from "lucide-react";
import Link from "next/link";

import type {
  CareersJob,
  CompanyProfile,
  CultureValue,
  HiringStep,
  Highlights,
  Location,
  Perk,
  Testimonial,
} from "@/lib/careers/types";

import { JobList } from "./jobs";
import { Container, ContentIcon, Markdown, Section } from "./primitives";
import { TRANSPORT_ORDER, TransitBand, TransportBadge, TransportIcon, transportLabel } from "./transport";

const ROUTE = "M40 380 C 220 120, 430 430, 640 210 S 930 70, 1060 150";
const STOPS = [
  [40, 380],
  [365, 300],
  [640, 210],
  [1060, 150],
] as const;

/** Background art behind the hero, chosen by brand.hero_style. Purely decorative. */
function HeroDecoration({ style }: { style: "glow" | "journey" }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute -top-32 -right-24 size-[28rem] rounded-full bg-accent opacity-15 blur-3xl" />
      <div className="absolute -bottom-40 left-1/3 size-[32rem] rounded-full bg-brand opacity-15 blur-3xl" />
      {style === "journey" ? (
        <svg
          viewBox="0 0 1100 480"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full opacity-60"
          // Fade the route out behind the headline so it never competes with text.
          style={{
            maskImage: "linear-gradient(to right, transparent 0%, transparent 38%, black 62%)",
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, transparent 38%, black 62%)",
          }}
        >
          <path
            d={ROUTE}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="journey-route"
          />
          {STOPS.map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r="9" fill="var(--accent)" opacity="0.25" />
              <circle cx={x} cy={y} r="4" fill="var(--accent)" />
            </g>
          ))}
          <g className="journey-plane" fill="var(--brand)">
            <path d="M-12 0 L-4 -3 L2 -12 L6 -12 L3 -3 L12 -2 L14 0 L12 2 L3 3 L6 12 L2 12 L-4 3 Z" />
            <animateMotion dur="16s" repeatCount="indefinite" rotate="auto" path={ROUTE} />
          </g>
        </svg>
      ) : null}
    </div>
  );
}

export function Hero({ company, openRoles }: { company: CompanyProfile; openRoles: number }) {
  return (
    <section className="relative isolate overflow-hidden border-b border-line">
      {/* eslint-disable-next-line @next/next/no-img-element -- local wallpaper */}
      <img src="/photos/banner-marina.webp" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-35" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-paper via-paper/85 to-paper/30" />
      <HeroDecoration style={company.brand.hero_style} />
      <Container className="relative grid gap-12 py-20 sm:py-28 lg:grid-cols-[1.4fr_1fr] lg:items-center">
        <div>
          <p className="glass-card inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium text-muted">
            <span className="relative flex size-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-brand" />
            </span>
            {openRoles} open {openRoles === 1 ? "role" : "roles"} at {company.name}
          </p>
          <h1 className="font-heading mt-6 text-4xl leading-[1.08] font-semibold sm:text-6xl">
            {company.tagline ?? `Build your career at ${company.name}`}
          </h1>
          {company.mission ? (
            <p className="mt-6 max-w-xl text-lg text-muted sm:text-xl">{company.mission}</p>
          ) : null}
          <div className="mt-10 flex flex-wrap gap-3">
            <Link
              href="/jobs"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground shadow-sm transition hover:opacity-90"
            >
              {company.site_config.hero_cta_label}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
            <Link
              href="/culture"
              className="glass-card inline-flex items-center rounded-full px-6 py-3 font-semibold transition hover:border-brand/50"
            >
              Life at {company.name}
            </Link>
          </div>
          <ul aria-label="Ways our travellers move" className="mt-10 flex flex-wrap gap-2">
            {TRANSPORT_ORDER.map((kind) => (
              <li key={kind} className="glass-card inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm text-muted">
                <span className="text-brand">
                  <TransportIcon kind={kind} className="size-4" />
                </span>
                {transportLabel(kind)}
              </li>
            ))}
          </ul>
        </div>
        {company.hero_image_url ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- content-managed image on any host */}
            <img
              src={company.hero_image_url}
              alt=""
              width={960}
              height={1200}
              fetchPriority="high"
              className="aspect-[4/5] w-full rounded-3xl object-cover shadow-2xl ring-1 ring-brand/30"
            />
            <div className="glass-card anim-fly absolute -left-6 top-10 hidden rounded-2xl px-4 py-3 sm:block">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="text-brand"><TransportIcon kind="plane" className="size-4 rotate-45" /></span>
                Chennai → Bali
              </p>
              <p className="text-xs text-muted">Planned by our team, door to door</p>
            </div>
            <div className="glass-card absolute -right-4 bottom-10 hidden rounded-2xl px-4 py-3 sm:block">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="text-brand"><TransportIcon kind="train" className="size-4" /></span>
                Flights, trains and stays
              </p>
              <p className="text-xs text-muted">One itinerary, made for one traveller</p>
            </div>
          </div>
        ) : company.stats.length ? (
          <dl className="grid grid-cols-2 gap-4">
            {company.stats.slice(0, 4).map((s, i) => (
              <div
                key={s.label}
                className={`rounded-2xl p-6 shadow-sm ${
                  i % 3 === 0 ? "bg-brand text-brand-foreground" : "glass-card"
                }`}
              >
                <dt className={`text-sm ${i % 3 === 0 ? "opacity-80" : "text-muted"}`}>{s.label}</dt>
                <dd className="font-heading mt-2 text-4xl font-semibold">{s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Container>
    </section>
  );
}

export function AboutSection({ company, full = false }: { company: CompanyProfile; full?: boolean }) {
  const paragraphs = company.about_md.split(/\n\s*\n/);
  const body = full ? company.about_md : paragraphs[0];
  return (
    <Section
      id="about"
      eyebrow={`About ${company.name}`}
      title={full ? "Our story" : "Who we are"}
      action={
        full ? null : (
          <Link href="/about" className="inline-flex items-center gap-1 font-semibold text-brand-strong">
            More about us <ArrowRight aria-hidden className="size-4" />
          </Link>
        )
      }
    >
      <div className={full ? "grid gap-10 lg:grid-cols-[2fr_1fr]" : "grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]"}>
        <Markdown className="text-lg">{body}</Markdown>
        {!full ? (
          <figure className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- local photo */}
            <img
              src="/photos/team-whiteboard.webp"
              alt="A Tripigo team planning an itinerary together"
              className="aspect-[3/2] w-full rounded-3xl object-cover shadow-2xl ring-1 ring-line"
            />
            <figcaption className="glass-card absolute -bottom-5 left-6 max-w-[calc(100%-3rem)] rounded-full px-4 py-1.5 text-sm font-semibold shadow-lg">
              Planning trips, together
            </figcaption>
          </figure>
        ) : null}
        {full && company.mission ? (
          <aside className="glass-card rounded-2xl p-8">
            <p className="text-sm font-semibold tracking-wide uppercase">Our mission</p>
            <p className="font-heading mt-3 text-2xl leading-snug">{company.mission}</p>
          </aside>
        ) : null}
      </div>
    </Section>
  );
}

export function StatsBand({ company }: { company: CompanyProfile }) {
  if (!company.stats.length) return null;
  return (
    <section aria-label="Company at a glance" className="relative">
      <Container className="py-12">
        <dl className="reveal-stagger grid grid-cols-2 gap-4 text-center md:grid-cols-4">
          {company.stats.map((s, i) => (
            <div key={s.label} className="glass-card glass-hover flex flex-col items-center rounded-2xl px-4 py-6">
              <span className="text-brand">
                <TransportIcon kind={TRANSPORT_ORDER[i % TRANSPORT_ORDER.length]} className="size-5" />
              </span>
              <dd className="font-heading mt-2 text-4xl font-semibold text-brand sm:text-5xl">{s.value}</dd>
              <dt className="mt-2 text-sm text-muted">{s.label}</dt>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}

export function CultureGrid({
  values,
  heading,
  linkToPage = false,
}: {
  values: CultureValue[];
  heading: string;
  linkToPage?: boolean;
}) {
  if (!values.length) return null;
  return (
    <Section
      id="culture"
      eyebrow="Culture"
      title={heading}
      intro="The principles we hire for, work by and hold each other to."
      wallpaper="/photos/wp-map.webp"
      action={
        linkToPage ? (
          <Link href="/culture" className="inline-flex items-center gap-1 font-semibold text-brand-strong">
            Our culture <ArrowRight aria-hidden className="size-4" />
          </Link>
        ) : null
      }
    >
      <ul className="reveal-stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {values.map((v) => (
          <li key={v.id} className="glass-card glass-hover rounded-2xl p-7">
            <span className="inline-flex size-11 items-center justify-center rounded-xl bg-brand/20 text-[#f2c766] ring-1 ring-brand/40">
              <ContentIcon name={v.icon} className="size-5" />
            </span>
            <h3 className="mt-5 text-lg font-semibold">{v.title}</h3>
            <p className="mt-2 text-muted">{v.description}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function PerksGrid({ perks }: { perks: Perk[] }) {
  if (!perks.length) return null;
  return (
    <Section
      id="perks"
      eyebrow="Benefits"
      title="Looking after you"
      intro="Support for your health, your growth and your life outside work."
      wallpaper="/photos/wp-backwaters.webp"
    >
      <ul className="reveal-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {perks.map((p) => (
          <li key={p.id} className="glass-card glass-hover flex gap-4 rounded-2xl p-5">
            <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/20 text-[#f2c766] ring-1 ring-brand/40">
              <ContentIcon name={p.icon} className="size-5" />
            </span>
            <div>
              {p.category ? (
                <p className="text-xs font-semibold tracking-wide text-[#f2c766]/80 uppercase">{p.category}</p>
              ) : null}
              <h3 className="font-semibold">{p.title}</h3>
              <p className="mt-1 text-sm text-muted">{p.description}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Testimonials({
  testimonials,
  locations,
}: {
  testimonials: Testimonial[];
  locations: Location[];
}) {
  if (!testimonials.length) return null;
  const byId = new Map(locations.map((l) => [l.id, l]));
  return (
    <Section id="testimonials" eyebrow="In their words" title="Hear from the team" wallpaper="/photos/wp-rooftop.webp">
      <ul className="reveal-stagger grid gap-6 lg:grid-cols-3">
        {testimonials.map((t) => {
          const loc = t.location_id ? byId.get(t.location_id) : undefined;
          return (
            <li key={t.id}>
              <figure className="glass-card glass-hover flex h-full flex-col rounded-2xl p-8">
                <Quote aria-hidden className="size-7 text-[#f2c766]" />
                <blockquote className="font-heading mt-4 flex-1 text-xl leading-snug">
                  “{t.quote}”
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3">
                  {t.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- content-managed image
                    <img src={t.photo_url} alt="" className="size-11 rounded-full object-cover" />
                  ) : (
                    <span
                      aria-hidden
                      className="inline-flex size-11 items-center justify-center rounded-full bg-brand font-semibold text-brand-foreground"
                    >
                      {t.person_name
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")}
                    </span>
                  )}
                  <span>
                    <span className="block font-semibold">{t.person_name}</span>
                    <span className="block text-sm text-muted">
                      {t.person_role}
                      {loc ? ` · ${loc.name}` : ""}
                    </span>
                  </span>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function LocationsGrid({
  locations,
  jobs,
  heading,
  linkToPage = false,
}: {
  locations: Location[];
  jobs: CareersJob[];
  heading: string;
  linkToPage?: boolean;
}) {
  if (!locations.length) return null;
  const counts = new Map<string, number>();
  for (const job of jobs) for (const l of job.locations) counts.set(l.id, (counts.get(l.id) ?? 0) + 1);

  return (
    <Section
      id="locations"
      eyebrow="Locations"
      title={heading}
      intro="Hubs where teams come together, and remote roles for when distance shouldn't matter."
      action={
        linkToPage ? (
          <Link href="/locations" className="inline-flex items-center gap-1 font-semibold text-brand-strong">
            All locations <ArrowRight aria-hidden className="size-4" />
          </Link>
        ) : null
      }
    >
      <ul className="reveal-stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {locations.map((loc) => {
          const n = counts.get(loc.id) ?? 0;
          return (
            <li key={loc.id} className="glass-card glass-hover group flex flex-col overflow-hidden rounded-2xl">
              {loc.image_url ? (
                <div className="relative aspect-[4/3] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element -- content-managed image */}
                  <img
                    src={loc.image_url}
                    alt={`${loc.city ?? loc.name}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                </div>
              ) : null}
              <div className="flex flex-1 flex-col p-6">
              <div className="flex items-center justify-between">
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-strong">
                  {loc.is_remote ? (
                    <Globe aria-hidden className="size-5" />
                  ) : loc.is_headquarters ? (
                    <Building2 aria-hidden className="size-5" />
                  ) : (
                    <MapPin aria-hidden className="size-5" />
                  )}
                </span>
                {loc.is_headquarters ? (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold">HQ</span>
                ) : null}
              </div>
              <h3 className="mt-4 text-lg font-semibold">{loc.name}</h3>
              <p className="text-sm text-muted">
                {loc.is_remote ? "Work from anywhere we hire" : [loc.region, loc.country].filter(Boolean).join(", ")}
              </p>
              {loc.description ? <p className="mt-3 flex-1 text-sm text-muted">{loc.description}</p> : null}
              <Link
                href={`/jobs?location=${loc.slug}`}
                className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-strong"
              >
                {n === 0 ? "No open roles right now" : `${n} open ${n === 1 ? "role" : "roles"}`}
                {n > 0 ? <ArrowRight aria-hidden className="size-4" /> : null}
              </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function JobsPreview({ jobs, heading }: { jobs: CareersJob[]; heading: string }) {
  return (
    <Section
      id="jobs"
      eyebrow="Join us"
      title={heading}
      action={
        <Link href="/jobs" className="inline-flex items-center gap-1 font-semibold text-brand-strong">
          View all {jobs.length} roles <ArrowRight aria-hidden className="size-4" />
        </Link>
      }
    >
      <JobList jobs={jobs.slice(0, 5)} />
    </Section>
  );
}

/** Generic showcase (destinations, products, programmes). Image optional. */
export function HighlightsSection({ highlights }: { highlights: CompanyProfile["highlights"] }) {
  if (!("items" in highlights) || !highlights.items.length) return null;
  const h = highlights as Highlights;
  return (
    <Section id="highlights" eyebrow={h.eyebrow ?? undefined} title={h.heading} intro={h.intro}>
      <ul className="reveal-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {h.items.map((item, i) => (
          <li
            key={item.title}
            className="group relative isolate flex min-h-52 flex-col justify-end overflow-hidden rounded-2xl border border-line p-6"
          >
            {item.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- content-managed image
              <img
                src={item.image_url}
                alt=""
                className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-500 group-hover:scale-105"
              />
            ) : (
              <div
                aria-hidden
                className="absolute inset-0 -z-20 transition duration-500 group-hover:scale-105"
                style={{
                  // Varied brand/accent gradients when no photo is provided.
                  background: `radial-gradient(120% 90% at ${i % 2 ? "0% 0%" : "100% 0%"}, color-mix(in oklab, var(${
                    i % 3 === 1 ? "--accent" : "--brand"
                  }) 55%, transparent), transparent 70%), var(--surface)`,
                }}
              />
            )}
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-paper/95 via-paper/40 to-transparent" />
            {item.tag ? (
              <span className="glass-card absolute top-5 left-5 rounded-full px-2.5 py-0.5 text-xs font-medium">
                {item.tag}
              </span>
            ) : null}
            <h3 className="font-heading text-2xl font-semibold">{item.title}</h3>
            {item.subtitle ? <p className="mt-1 text-sm text-muted">{item.subtitle}</p> : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The candidate journey, shown as a route with stops. */
export function ProcessSection({ steps, heading }: { steps: HiringStep[]; heading: string }) {
  if (!steps.length) return null;
  return (
    <Section
      id="process"
      eyebrow="How hiring works"
      title={heading}
      intro="No surprises: here's every stop between applying and your first day."
      wallpaper="/photos/wp-journey.webp"
    >
      <ol className="reveal-stagger relative grid gap-5 md:grid-cols-[repeat(auto-fit,minmax(0,1fr))] md:gap-4">
        {/* The dotted route connecting the stops (horizontal on desktop, vertical on mobile). */}
        <div
          aria-hidden
          className="absolute top-8 bottom-8 left-[1.6rem] border-l-2 border-dashed border-[#f2c766]/50 md:top-[2.85rem] md:right-[8%] md:bottom-auto md:left-[8%] md:border-t-2 md:border-l-0"
        />
        {steps.map((step, i) => (
          <li key={step.title} className="glass-card glass-hover relative flex gap-4 rounded-2xl p-4 md:flex-col md:items-center md:p-5 md:text-center">
            <span className="relative z-10 flex shrink-0 flex-col items-center gap-1">
              <TransportBadge kind={TRANSPORT_ORDER[i % TRANSPORT_ORDER.length]} />
              <span className="text-xs font-semibold text-[#f2c766]">Stop {i + 1}</span>
            </span>
            <div>
              <h3 className="font-semibold">{step.title}</h3>
              {step.duration ? (
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#f2c766]">
                  <Clock aria-hidden className="size-3.5" />
                  {step.duration}
                </p>
              ) : null}
              <p className="mt-2 text-sm text-muted">{step.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** Three photos in a staggered mosaic, for the About and Culture pages. */
export function PhotoMosaic({
  eyebrow,
  title,
  photos,
}: {
  eyebrow: string;
  title: string;
  photos: { src: string; alt: string; caption: string }[];
}) {
  return (
    <Section eyebrow={eyebrow} title={title}>
      <ul className="reveal-stagger grid gap-5 md:grid-cols-3">
        {photos.map((p, i) => (
          <li key={p.src} className={i === 1 ? "md:translate-y-8" : ""}>
            <figure className="glass-card glass-hover group overflow-hidden rounded-3xl">
              <div className="aspect-[4/5] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- local photo */}
                <img
                  src={p.src}
                  alt={p.alt}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                />
              </div>
              <figcaption className="px-5 py-4 text-sm text-muted">{p.caption}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Full-width wallpaper band that sends people to the open roles. */
export function JourneyCta({
  company,
  image = "/photos/banner-desert.webp",
}: {
  company: CompanyProfile;
  image?: string;
}) {
  return (
    <section aria-label="Join us" className="relative isolate overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- local wallpaper */}
      <img src={image} alt="" loading="lazy" className="ken-burns absolute inset-0 -z-20 h-full w-full object-cover" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
      <Container className="on-wallpaper py-20 sm:py-28">
        <div className="glass-card reveal max-w-xl rounded-3xl p-8 sm:p-10">
        <p className="text-sm font-semibold tracking-[0.2em] text-[#f2c766] uppercase">Your next journey</p>
        <h2 className="font-heading mt-3 max-w-xl text-4xl font-semibold sm:text-5xl">
          Help a million travellers find their way.
        </h2>
        <p className="mt-4 max-w-lg text-lg text-[#f7f1e5]/85">
          Product, engineering, catalog, sales, marketing and more. Find the role that fits you at {company.name}.
        </p>
        <Link
          href="/jobs"
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground shadow-lg transition hover:opacity-90"
        >
          {company.site_config.hero_cta_label}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
        </div>
      </Container>
      <TransitBand className="on-wallpaper -mt-8" />
    </section>
  );
}

/** Photos of the ways our travellers move, each with an animated badge. */
export function TravelModes() {
  const modes = [
    { kind: "plane" as const, src: "/photos/travel-flight.webp", title: "Flights", text: "Fares, connections and the window seat, sorted before take-off." },
    { kind: "train" as const, src: "/photos/travel-train.webp", title: "Trains", text: "From the Nilgiri toy train to overnight sleepers across the country." },
    { kind: "bus" as const, src: "/photos/travel-bus.webp", title: "Buses", text: "Coastal sleeper coaches and hill routes, booked seat by seat." },
  ];
  return (
    <Section
      id="travel"
      eyebrow="Every way to travel"
      title="By air, rail and road"
      intro="Our teams stitch every leg of a trip into one plan. These are the journeys you'd help build."
    >
      <ul className="reveal-stagger grid gap-5 md:grid-cols-3">
        {modes.map((m) => (
          <li key={m.kind}>
            <figure className="glass-card glass-hover group relative isolate overflow-hidden rounded-3xl">
              <div className="aspect-[4/3] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- local photo */}
                <img
                  src={m.src}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
                />
              </div>
              <figcaption className="glass-card absolute inset-x-3 bottom-3 flex items-start gap-3 rounded-2xl p-4">
                <TransportBadge kind={m.kind} className="size-10" />
                <span>
                  <span className="block font-semibold">{m.title}</span>
                  <span className="block text-sm text-muted">{m.text}</span>
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}
