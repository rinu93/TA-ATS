import { CalendarPlus, Clock, MapPin, Navigation, Plane, Video } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OtherTimesForm, SlotPicker } from "@/components/careers/self-schedule";
import { COMPANY } from "@/lib/scheduling/messages";
import { getSelfSchedule, type SelfSchedule } from "@/lib/scheduling/self-schedule";
import { durationLabel, rangeLabel, slotLabel } from "@/lib/scheduling/time";

export const metadata: Metadata = {
  title: "Your interview",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SchedulePage({ params }: PageProps<"/schedule/[token]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-surface" />}>
        <Schedule params={params} />
      </Suspense>
    </div>
  );
}

async function Schedule({ params }: Pick<PageProps<"/schedule/[token]">, "params">) {
  const { token } = await params;
  const s = await getSelfSchedule(token);
  if (!s) notFound();
  const tz = s.timezone;
  const stage = s.stage_name ?? "interview";
  const inChennai = s.mode === "f2f" && s.location?.city === "Chennai";

  return (
    <article className="space-y-8">
      <header>
        <p className="text-xs font-semibold tracking-[0.2em] text-brand uppercase">
          {COMPANY} · {s.job_title}
        </p>
        <h1 className="mt-2 font-heading text-3xl leading-tight font-medium sm:text-4xl">
          {headline(s, stage)}
        </h1>
        <Progress stages={s.stages} position={s.stage_position} />
      </header>

      <Facts s={s} stage={stage} />

      {s.status === "awaiting_candidate" && !s.expired && (
        <section className="space-y-6">
          <SlotPicker token={token} slots={s.slots} timeZone={tz} firstName={s.candidate_first_name} rescheduling={false} />
          {inChennai && <TravelNote />}
          <OtherTimesForm token={token} sent={s.candidate_note} />
          {s.expires_at && (
            <p className="text-xs text-muted">These times are held for you until {slotLabel(s.expires_at, tz)}.</p>
          )}
        </section>
      )}

      {s.status === "awaiting_candidate" && s.expired && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm">
          This link has expired, so the times may have gone to someone else. Reply to the recruiter&apos;s message and
          they&apos;ll send new ones.
        </p>
      )}

      {s.status === "scheduled" && s.starts_at && (
        <section className="space-y-6">
          <div className="flex flex-wrap gap-3">
            <a
              href={`/schedule/${token}/ics`}
              className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-brand-foreground"
            >
              <CalendarPlus aria-hidden className="size-4" /> Add to calendar
            </a>
            {s.mode === "f2f" && s.location?.address && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.location.name}, ${s.location.address}`)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-semibold"
              >
                <Navigation aria-hidden className="size-4" /> Directions
              </a>
            )}
            {s.mode === "virtual" && s.meeting_url && (
              <a
                href={s.meeting_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-semibold"
              >
                <Video aria-hidden className="size-4" /> Join link
              </a>
            )}
          </div>
          {s.mode === "f2f" && (
            <p className="text-sm text-muted">Please bring a government photo ID for your visitor pass and arrive 10 minutes early.</p>
          )}
          {s.can_change ? (
            <details className="rounded-2xl border border-line bg-surface p-5">
              <summary className="cursor-pointer text-sm font-semibold">Need a different time?</summary>
              <p className="mt-2 mb-4 text-sm text-muted">You can move it up to 24 hours before. Pick one of these:</p>
              <SlotPicker token={token} slots={s.slots} timeZone={tz} firstName={s.candidate_first_name} rescheduling />
            </details>
          ) : (
            <p className="text-xs text-muted">Need to change it? Reply to the recruiter&apos;s message. Changes here close 24 hours before.</p>
          )}
        </section>
      )}

      {(s.status === "cancelled" || s.status === "no_show") && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm">
          This interview is no longer going ahead. The recruiter will be in touch about next steps.
        </p>
      )}
      {s.status === "completed" && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm">
          Thanks for your time, {s.candidate_first_name}. The team is reviewing and the recruiter will be in touch.
        </p>
      )}
    </article>
  );
}

function headline(s: SelfSchedule, stage: string) {
  if (s.status === "scheduled") return <>You&apos;re booked, {s.candidate_first_name}. See you soon.</>;
  if (s.status === "awaiting_candidate") return <>Hi {s.candidate_first_name}, pick a time for your {stage}.</>;
  return <>Your {stage}</>;
}

function Progress({ stages, position }: { stages: string[]; position: number }) {
  if (stages.length < 2) return null;
  return (
    <ol className="mt-6 flex gap-1" aria-label="Your progress">
      {stages.map((name, i) => {
        const state = i + 1 < position ? "done" : i + 1 === position ? "now" : "next";
        return (
          <li key={name} className="min-w-0 flex-1" aria-current={state === "now" ? "step" : undefined}>
            <span
              className={`block h-1.5 rounded-full ${state === "next" ? "bg-line" : "bg-brand"} ${state === "now" ? "opacity-100" : state === "done" ? "opacity-60" : ""}`}
            />
            <span className={`mt-1.5 block truncate text-[11px] ${state === "now" ? "font-semibold text-ink" : "text-muted"}`}>
              {state === "now" && <Plane aria-hidden className="mr-1 inline size-3 text-brand" />}
              {name}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Facts({ s, stage }: { s: SelfSchedule; stage: string }) {
  const tz = s.timezone;
  return (
    <section className="grid gap-4 rounded-3xl border border-line bg-surface p-5 sm:grid-cols-2">
      <div>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Clock aria-hidden className="size-3.5" /> {s.starts_at && s.status === "scheduled" ? "When" : "How long"}
        </p>
        <p className="mt-1 font-semibold">
          {s.starts_at && s.ends_at && s.status === "scheduled" ? (
            <>
              {slotLabel(s.starts_at, tz).split(",")[0]}, {rangeLabel(s.starts_at, s.ends_at, tz)} IST
            </>
          ) : (
            `${durationLabel(s.duration_minutes)} ${stage}`
          )}
        </p>
      </div>
      <div>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          {s.mode === "f2f" ? <MapPin aria-hidden className="size-3.5" /> : <Video aria-hidden className="size-3.5" />} Where
        </p>
        <p className="mt-1 font-semibold">
          {s.mode === "virtual" ? "Video call" : (s.location?.name ?? "Our office")}
        </p>
        {s.mode === "f2f" && (
          <p className="text-xs text-muted">
            {[s.room ? [s.room.name, s.room.floor].filter(Boolean).join(", ") : null, s.location?.address].filter(Boolean).join(" · ")}
          </p>
        )}
        {s.mode === "virtual" && <p className="text-xs text-muted">{s.meeting_url ? "Link below" : "We'll send the link before the call"}</p>}
      </div>
      {s.panel.length > 0 && (
        <div className="sm:col-span-2">
          <p className="text-xs text-muted">You&apos;ll meet</p>
          <ul className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {s.panel.map((p) => (
              <li key={p.name}>
                <span className="font-semibold">{p.name}</span>
                {p.title && <span className="text-muted">, {p.title}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function TravelNote() {
  return (
    <p className="flex gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <Plane aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />
      <span>
        <span className="font-semibold">Travelling from outside Chennai?</span> Pick a time from late morning so you
        can travel the same day, and mention it in your reply. The recruiter will help with the details.
      </span>
    </p>
  );
}
