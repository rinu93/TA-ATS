import { AlertTriangle, CalendarPlus, CheckCircle2, Plane, UserRound, Video } from "lucide-react";
import Link from "next/link";

import type { MyInterviews } from "@/lib/ats/scheduler";
import type { Interview } from "@/lib/ats/types";
import { dayLabel, rangeLabel, slotLabel, zonedParts } from "@/lib/scheduling/time";

import { InterviewStatusBadge, ModeBadge } from "./scheduler-ui";
import { buttonClass, Card, EmptyState, PageHeader } from "./ui";
import { NAV_FORWARD } from "@/components/transitions";

/**
 * Home for interviewers: the panels they sit on, interviews to wrap up and
 * their time away. Recruiting metrics stay on the recruiter scorecard.
 */
export function InterviewerHome({ me, firstName, data }: { me: string; firstName: string; data: MyInterviews }) {
  const tz = data.timeZone;
  const dateOf = (i: Interview) => (i.starts_at ? zonedParts(i.starts_at, tz).date : null);
  const weekAhead = new Date(`${data.today}T00:00:00Z`).getTime() + 7 * 86_400_000;
  const todayCount = data.upcoming.filter((i) => dateOf(i) === data.today).length;
  const weekCount = data.upcoming.filter((i) => {
    const d = dateOf(i);
    return d !== null && new Date(`${d}T00:00:00Z`).getTime() < weekAhead;
  }).length;

  // Interviews that fall in the person's own time away: they should tell the recruiter.
  const clashes = (i: Interview) =>
    Boolean(i.starts_at && i.ends_at) &&
    data.away.some((t) => Date.parse(i.starts_at!) < Date.parse(t.ends_at) && Date.parse(i.ends_at!) > Date.parse(t.starts_at));

  const stats = [
    { label: "Today", value: todayCount },
    { label: "Next 7 days", value: weekCount },
    { label: "To wrap up", value: data.toWrapUp.length },
    { label: "Done (30 days)", value: data.completedLast30 },
  ];

  // Group upcoming interviews by day; ones still waiting for the candidate go last.
  const groups = new Map<string, Interview[]>();
  for (const i of data.upcoming) {
    const key = dateOf(i) ?? "pending";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }

  return (
    <>
      <p className="text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">Your interviews</p>
      <PageHeader title={`Hello, ${firstName}`} description="The panels you're on, and anything waiting on you." />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className={`glass rounded-2xl p-4 ${s.label === "To wrap up" && s.value > 0 ? "border-warning/60" : ""}`}>
            <dt className="text-xs font-medium text-muted">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Coming up · next 2 weeks">
          {data.upcoming.length === 0 ? (
            <EmptyState title="No interviews coming up">When a recruiter puts you on a panel, it shows here.</EmptyState>
          ) : (
            <div className="space-y-5">
              {[...groups.entries()].map(([day, items]) => (
                <section key={day}>
                  <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
                    {day === "pending" ? "Waiting for the candidate to pick" : day === data.today ? `Today · ${dayLabel(day)}` : dayLabel(day)}
                  </h3>
                  <ul className="space-y-2">
                    {items.map((i) => (
                      <UpcomingRow key={i.id} interview={i} me={me} tz={tz} away={clashes(i)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="To wrap up">
            {data.toWrapUp.length === 0 ? (
              <EmptyState title="Nothing to wrap up">Interviews you&apos;ve finished are all marked.</EmptyState>
            ) : (
              <ul className="space-y-2">
                {data.toWrapUp.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-warning/40 p-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {i.candidate_name} · {i.stage_name}
                      </span>
                      <span className="block truncate text-xs text-muted">{i.starts_at ? slotLabel(i.starts_at, tz) : ""}</span>
                    </span>
                    <Link href={`/ats/scheduler/interviews/${i.id}`} transitionTypes={NAV_FORWARD} className={buttonClass.primary}>
                      <CheckCircle2 aria-hidden className="size-4" /> Mark done
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Mark each interview completed, or flag a no-show, so the candidate can move on.</p>
          </Card>

          <Card
            title="Your time away"
            actions={
              <Link href="/ats/scheduler/time-away" className={buttonClass.secondary}>
                <Plane aria-hidden className="size-4" /> Add time away
              </Link>
            }
          >
            {data.away.length === 0 ? (
              <EmptyState title="Nothing planned">Add leave or focus time and nobody will book you then.</EmptyState>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.away.map((t) => (
                  <li key={t.id} className="rounded-lg bg-raised p-2.5">
                    <span className="block font-medium">
                      {slotLabel(t.starts_at, tz)} → {slotLabel(t.ends_at, tz)}
                    </span>
                    {t.reason && <span className="block text-xs text-muted">{t.reason}</span>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Booking suggestions skip you while you&apos;re away.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function UpcomingRow({ interview: i, me, tz, away }: { interview: Interview; me: string; tz: string; away: boolean }) {
  const mine = i.panel.find((p) => p.profile_id === me);
  const others = i.panel.filter((p) => p.profile_id !== me).map((p) => p.name.split(" ")[0]);
  const where = i.mode === "f2f" ? [i.room_name, i.room_floor, i.location_name].filter(Boolean).join(" · ") : null;
  return (
    <li className={`rounded-xl border p-3 sm:flex sm:items-start sm:gap-4 ${away ? "border-danger/60" : "border-line"}`}>
      <span className="block w-28 shrink-0 text-sm font-semibold tabular-nums">
        {i.starts_at && i.ends_at ? rangeLabel(i.starts_at, i.ends_at, tz) : "Time not set"}
      </span>
      <span className="mt-1 block min-w-0 flex-1 sm:mt-0">
        <Link href={`/ats/scheduler/interviews/${i.id}`} transitionTypes={NAV_FORWARD} className="block truncate font-medium hover:underline">
          {i.candidate_name} · {i.stage_name}
        </Link>
        <span className="block truncate text-xs text-muted">
          {i.requisition_code ? `${i.requisition_code} · ` : ""}
          {i.job_title}
        </span>
        {away && (
          <span className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-danger">
            <AlertTriangle aria-hidden className="size-3.5" /> You&apos;re away then. Ask the recruiter to move it or swap you out.
          </span>
        )}
        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          {i.status === "scheduled" ? <ModeBadge mode={i.mode} office={i.location_name} /> : <InterviewStatusBadge status={i.status} />}
          {where && <span className="text-muted">{where}</span>}
          {mine?.focus && <span className="text-ink">Your focus: {mine.focus}</span>}
          {mine && !mine.is_required && <span className="text-muted">Optional for you</span>}
          {others.length > 0 && <span className="text-muted">With {others.join(", ")}</span>}
        </span>
        <span className="mt-2 flex flex-wrap gap-2">
          <Link href={`/ats/candidates/${i.candidate_id}`} transitionTypes={NAV_FORWARD} className={buttonClass.ghost}>
            <UserRound aria-hidden className="size-4" /> Profile & CV
          </Link>
          {i.starts_at && (
            <a href={`/ats/scheduler/interviews/${i.id}/ics`} className={buttonClass.ghost}>
              <CalendarPlus aria-hidden className="size-4" /> Calendar file
            </a>
          )}
          {i.mode === "virtual" && i.meeting_url && (
            <a href={i.meeting_url} target="_blank" rel="noreferrer" className={buttonClass.ghost}>
              <Video aria-hidden className="size-4" /> Join call
            </a>
          )}
        </span>
      </span>
    </li>
  );
}
