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
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={`py-16 sm:py-20 ${className}`}>
      <Container>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            {eyebrow ? (
              <p className="text-sm font-semibold tracking-wide text-brand-strong uppercase">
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
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-line bg-brand-soft">
      <Container className="py-14 sm:py-20">
        {eyebrow ? (
          <p className="text-sm font-semibold tracking-wide text-brand-strong uppercase">{eyebrow}</p>
        ) : null}
        <h1 className="font-heading mt-2 max-w-3xl text-4xl font-semibold sm:text-5xl">{title}</h1>
        {intro ? <div className="mt-5 max-w-2xl text-lg text-muted">{intro}</div> : null}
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
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
      {children}
    </span>
  );
}
