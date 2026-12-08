import {
  Compass,
  Globe,
  Luggage,
  Plane,
  Route,
  Baby,
  BookOpen,
  Heart,
  House,
  Leaf,
  type LucideIcon,
  PenLine,
  ShieldCheck,
  Sparkles,
  Sprout,
  Sun,
  Target,
  TrendingUp,
  Users,
  Wallet,
  Laptop,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";

// Icon names usable in content YAML (culture_values[].icon, perks[].icon).
const ICONS: Record<string, LucideIcon> = {
  heart: Heart,
  pen: PenLine,
  bolt: Zap,
  target: Target,
  sprout: Sprout,
  leaf: Leaf,
  shield: ShieldCheck,
  sun: Sun,
  book: BookOpen,
  chart: TrendingUp,
  baby: Baby,
  home: House,
  users: Users,
  wallet: Wallet,
  laptop: Laptop,
  compass: Compass,
  globe: Globe,
  luggage: Luggage,
  plane: Plane,
  route: Route,
};

export function ContentIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = (name && ICONS[name]) || Sparkles;
  return <Icon aria-hidden className={className} />;
}

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Section({
  id,
  eyebrow,
  title,
  intro,
  action,
  children,
  className = "",
  wallpaper,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** AI-generated wallpaper behind the section; cards on it should be glass. */
  wallpaper?: string;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`py-16 sm:py-20 ${wallpaper ? "on-wallpaper relative isolate overflow-hidden py-20 sm:py-28" : ""} ${className}`}
    >
      {wallpaper ? (
        <>
          <div
            aria-hidden
            className="wallpaper-img absolute inset-0 -z-20"
            style={{ backgroundImage: `url(${wallpaper})` }}
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-gradient-to-b from-[#05070c]/85 via-[#05070c]/55 to-[#05070c]/85"
          />
        </>
      ) : null}
      <Container>
        <div className="reveal flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            {eyebrow ? (
              <p className={`text-sm font-semibold tracking-wide uppercase ${wallpaper ? "text-[#f2c766]" : "text-brand-strong"}`}>
                {eyebrow}
              </p>
            ) : null}
            <h2 id={headingId} className="font-heading mt-2 text-3xl font-semibold sm:text-4xl">
              {title}
            </h2>
            {intro ? <div className="mt-4 text-lg text-muted">{intro}</div> : null}
          </div>
          {action}
        </div>
        <div className="mt-10">{children}</div>
      </Container>
    </section>
  );
}

export function PageHeader({
  eyebrow,
  title,
  intro,
  image,
  variant = "standard",
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  /** Wallpaper photo behind the header; text sits on a dark fade on the left. */
  image?: string | null;
  variant?: "standard" | "compact";
  children?: ReactNode;
}) {
  if (image) {
    return (
      <div className="relative isolate overflow-hidden border-b border-line bg-[#05070c]">
        {/* eslint-disable-next-line @next/next/no-img-element -- local wallpaper */}
        <img src={image} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover" />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/60 to-black/10"
        />
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-paper to-transparent" />
        <Container className="on-wallpaper py-14 sm:py-24">
          {eyebrow ? (
            <p className="glass-card inline-flex rounded-full px-3 py-1 text-xs font-semibold tracking-[0.2em] text-[#f2c766] uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="font-heading mt-3 max-w-3xl text-4xl font-semibold drop-shadow sm:text-6xl">{title}</h1>
          {intro ? <div className="mt-4 max-w-xl text-base leading-relaxed text-[#f7f1e5] sm:text-lg">{intro}</div> : null}
          {children}
        </Container>
      </div>
    );
  }
  return (
    <div className={`border-b border-line bg-brand-soft ${variant === "compact" ? "careers-jobs-banner" : ""}`}>
      <Container className={variant === "compact" ? "relative py-6 sm:py-9" : "py-14 sm:py-20"}>
        {eyebrow ? (
          <p className="text-sm font-semibold tracking-wide text-brand-strong uppercase">{eyebrow}</p>
        ) : null}
        <h1 className="font-heading mt-2 max-w-3xl text-4xl font-semibold sm:text-5xl">{title}</h1>
        {intro ? <div className="mt-3 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">{intro}</div> : null}
        {children}
      </Container>
    </div>
  );
}

/** Markdown from content/job descriptions. Raw HTML is not rendered (safe by default). */
export function Markdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`space-y-4 leading-relaxed text-ink/90 ${className}`}>
      <ReactMarkdown
        components={{
          h1: (p) => <h2 className="font-heading pt-4 text-2xl font-semibold text-ink" {...p} />,
          h2: (p) => <h2 className="font-heading pt-4 text-2xl font-semibold text-ink" {...p} />,
          h3: (p) => <h3 className="pt-2 text-lg font-semibold text-ink" {...p} />,
          ul: (p) => <ul className="list-disc space-y-2 pl-5 marker:text-brand" {...p} />,
          ol: (p) => <ol className="list-decimal space-y-2 pl-5" {...p} />,
          a: (p) => <a className="font-medium text-brand-strong underline underline-offset-2" {...p} />,
          strong: (p) => <strong className="font-semibold text-ink" {...p} />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="glass-card inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-muted">
      {children}
    </span>
  );
}
