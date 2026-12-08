import { AlertTriangle, CalendarOff, ChevronLeft, ChevronRight, Plane } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ApplyFixButton } from "@/components/ats/scheduler-client";
import { DayTimeline, InterviewStatusBadge, LoadBar, ModeBadge } from "@/components/ats/scheduler-ui";
import { Badge, buttonClass, Card, cx, EmptyState, Initials, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getSchedulerHome } from "@/lib/ats/scheduler";
import { canSchedule, QUEUE_STATE_LABELS, type QueueRow, type QueueState } from "@/lib/ats/types";
import { addDays, dayLabel, daysUntil, rangeLabel, slotLabel, zonedParts } from "@/lib/scheduling/time";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Scheduler" };

export default function SchedulerPage({ searchParams }: PageProps<"/ats/scheduler">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Scheduler searchParams={searchParams} />
    </PageReveal>
  );
}

const TABS: { key: string; label: string; states: QueueState[] }[] = [
  { key: "todo", label: "To do", states: ["to_schedule"] },
  { key: "candidate", label: "With candidate", states: ["with_candidate"] },
  { key: "attention", label: "Needs attention", states: ["candidate_asked", "link_expired"] },
];

function param(v: string | string[] | undefined): string | null {
  return typeof v === "string" ? v : null;
}

async function Scheduler({ searchParams }: Pick<PageProps<"/ats/scheduler">, "searchParams">) {
  const sp = await searchParams;
  const [staff, home] = await Promise.all([getStaff(), getSchedulerHome(param(sp.day))]);
  const { setup, stats } = home;
  const tz = setup.settings.timezone;
  const scheduler = canSchedule(staff.role);
  const firstName = staff.full_name.split(" ")[0];
  const view = param(sp.view) === "people" ? "people" : "rooms";
  const tabKey = TABS.some((t) => t.key === param(sp.tab)) ? param(sp.tab)! : "todo";
  const tab = TABS.find((t) => t.key === tabKey)!;
  const office =
    setup.offices.find((o) => o.id === param(sp.office)) ??
    setup.offices.find((o) => o.is_headquarters) ??
    setup.offices[0] ??
    null;
  const queue = home.queue.filter((q) => tab.states.includes(q.queue_state));
  const counts = Object.fromEntries(
    TABS.map((t) => [t.key, home.queue.filter((q) => t.states.includes(q.queue_state)).length]),
  );
  const conflictIds = new Set(home.conflicts.flatMap((c) => [c.interview_id, c.other_interview_id ?? ""]));
  const isToday = home.day === home.today;
  const link = (over: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const merged = { day: home.day === home.today ? null : home.day, view, tab: tabKey === "todo" ? null : tabKey, office: param(sp.office), ...over };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/ats/scheduler?${s}` : "/ats/scheduler";
  };

  const headline = isToday
    ? `${stats.today} ${stats.today === 1 ? "interview" : "interviews"} today.`
    : `${stats.today} ${stats.today === 1 ? "interview" : "interviews"} on ${dayLabel(home.day)}.`;
  const clashes = home.conflicts.length;

  return (
    <>
      <p className="text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">
        Scheduler · {dayLabel(home.today)} · {office?.name ?? "All offices"}
      </p>
      <PageHeader
        title={
          <span className="font-heading text-3xl leading-tight font-medium">
            {firstName}, <em className="text-brand">{headline}</em>
            <br />
            {clashes === 0 ? "No clashes to fix." : `${clashes} ${clashes === 1 ? "clash" : "clashes"} to fix.`}
          </span>
        }
        actions={
          <>
            <Link href="/ats/scheduler/time-away" className={buttonClass.secondary}>
              <CalendarOff aria-hidden className="size-4" /> Time away
            </Link>
            {scheduler && (
              <Link href="/ats/candidates" className={buttonClass.primary}>
                + Schedule interview
              </Link>
            )}
          </>
        }
      />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label={isToday ? "Interviews today" : `Interviews ${dayLabel(home.day)}`} value={stats.today} />
        <Stat label="Face to face · virtual" value={`${stats.f2f} · ${stats.virtual}`} />
        <Stat label="Waiting to be scheduled" value={stats.toSchedule} tone={stats.toSchedule ? "warning" : undefined} />
        <Stat label="With the candidate" value={stats.withCandidate} />
        <Stat label="Clashes" value={clashes} tone={clashes ? "danger" : "success"} />
        <Stat label="No-show rate · 30 days" value={stats.noShowRate === null ? "—" : `${stats.noShowRate}%`} />
      </dl>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[24rem_minmax(0,1fr)]">
        <Card
          title="Scheduling queue"
          actions={<Badge className="bg-brand-soft text-brand">{home.queue.length} open</Badge>}
          className="self-start"
        >
          <nav aria-label="Queue" className="mb-3 flex gap-1 rounded-xl bg-raised p-1 text-xs">
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={link({ tab: t.key === "todo" ? null : t.key })}
                aria-current={t.key === tabKey ? "page" : undefined}
                className={cx(
                  "flex-1 rounded-lg px-2 py-1.5 text-center font-medium",
                  t.key === tabKey ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {t.label} · {counts[t.key]}
              </Link>
            ))}
          </nav>
          {queue.length === 0 ? (
            <EmptyState title="Nothing here">
              {tab.key === "todo" ? "Everyone at a screening or interview stage has a slot." : "No candidates in this list."}
            </EmptyState>
          ) : (
            <ul className="max-h-[36rem] space-y-2 overflow-y-auto pr-1">
              {queue.slice(0, 40).map((q) => (
                <QueueItem key={q.application_id} q={q} scheduler={scheduler} />
              ))}
            </ul>
          )}
        </Card>

        <Card
          title={
            <span className="flex flex-wrap items-center gap-3">
              {isToday ? "Today" : dayLabel(home.day)} by {view === "rooms" ? "room & link" : "interviewer"}
              <span className="flex rounded-lg bg-raised p-0.5 text-xs font-medium">
                <Link href={link({ view: null })} className={cx("rounded-md px-2 py-1", view === "rooms" ? "bg-surface" : "text-muted")}>
                  Rooms
                </Link>
                <Link href={link({ view: "people" })} className={cx("rounded-md px-2 py-1", view === "people" ? "bg-surface" : "text-muted")}>
                  Interviewers
                </Link>
              </span>
            </span>
          }
          actions={
            <span className="flex items-center gap-1 text-xs">
              {view === "rooms" && setup.offices.length > 1 && (
                <span className="mr-2 flex flex-wrap gap-1">
                  {setup.offices.filter((o) => o.rooms.length).map((o) => (
                    <Link
                      key={o.id}
                      href={link({ office: o.is_headquarters ? null : o.id })}
                      className={cx("rounded-md px-1.5 py-0.5", o.id === office?.id ? "bg-brand-soft text-ink" : "text-muted hover:text-ink")}
                    >
                      {o.city ?? o.name}
                    </Link>
                  ))}
                </span>
              )}
              <Link href={link({ day: addDays(home.day, -1) })} aria-label="Previous day" className={buttonClass.ghost}>
                <ChevronLeft aria-hidden className="size-4" />
              </Link>
              {!isToday && (
                <Link href={link({ day: null })} className={buttonClass.ghost}>
                  Today
                </Link>
              )}
              <Link href={link({ day: addDays(home.day, 1) })} aria-label="Next day" className={buttonClass.ghost}>
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            </span>
          }
        >
          <DayTimeline
            interviews={home.dayInterviews}
            office={office}
            view={view}
            dayStart={setup.settings.day_start}
            dayEnd={setup.settings.day_end}
            timeZone={tz}
            now={isToday ? new Date().toISOString() : null}
            conflictIds={conflictIds}
          />
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Card
          title={
            <span className="flex items-center gap-2">
              <AlertTriangle aria-hidden className={cx("size-4", clashes ? "text-danger" : "text-success")} />
              {clashes ? `Clashes · ${clashes}` : "Clashes"}
            </span>
          }
        >
          {home.conflicts.length === 0 ? (
            <EmptyState title="No clashes">
              Bookings are checked against everyone&apos;s interviews and time away before they&apos;re made.
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {home.conflicts.slice(0, 6).map((c) => {
                const move = c.other ?? c.interview;
                return (
                  <li key={`${c.kind}-${c.interview_id}-${c.other_interview_id}-${c.profile_id}`} className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                    <p>
                      {c.kind === "panel_clash" ? (
                        <>
                          <b>{c.person}</b> is on two panels at {slotLabel(c.starts_at, tz)}:{" "}
                          <Link href={`/ats/scheduler/interviews/${c.interview_id}`} transitionTypes={NAV_FORWARD} className="underline">
                            {c.interview?.candidate_name}
                          </Link>{" "}
                          and{" "}
                          <Link href={`/ats/scheduler/interviews/${c.other_interview_id}`} transitionTypes={NAV_FORWARD} className="underline">
                            {c.other?.candidate_name}
                          </Link>
                          .
                        </>
                      ) : (
                        <>
                          <b>{c.person}</b> is away ({c.reason ?? "time away"}) during{" "}
                          <Link href={`/ats/scheduler/interviews/${c.interview_id}`} transitionTypes={NAV_FORWARD} className="underline">
                            {c.interview?.candidate_name}&apos;s {c.interview?.stage_name}
                          </Link>{" "}
                          at {slotLabel(c.starts_at, tz)}.
                        </>
                      )}
                    </p>
                    {scheduler && move && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        {c.fix ? (
                          <>
                            <span className="text-xs text-muted">
                              ✨ Move {move.candidate_name.split(" ")[0]} to {slotLabel(c.fix.starts_at, tz)}
                              {c.fix.room_name ? ` · ${c.fix.room_name}` : ""}: the panel is free
                            </span>
                            <ApplyFixButton interviewId={move.id} startsAt={c.fix.starts_at} />
                          </>
                        ) : (
                          <Link href={`/ats/scheduler/interviews/${move.id}`} transitionTypes={NAV_FORWARD} className={buttonClass.secondary}>
                            Find another time
                          </Link>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={`Interviewer load · ${home.loadWeek.next ? "next week" : "this week"}`}>
          <p className="-mt-1 mb-3 text-xs text-muted">
            {dayLabel(home.loadWeek.monday)} to {dayLabel(addDays(home.loadWeek.monday, 6))}
          </p>
          {home.load.length === 0 ? (
            <EmptyState title={`No interviews booked ${home.loadWeek.next ? "next" : "this"} week`} />
          ) : (
            <ul className="space-y-2.5">
              {home.load.map((p) => (
                <li key={p.profile_id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <Initials name={p.name} className="size-7 text-[10px]" />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <LoadBar count={p.count} cap={home.weeklyCap} />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted">
            Cap: {setup.settings.max_per_interviewer_per_day} a day, {home.weeklyCap} a week. Suggestions skip anyone at their daily cap.
          </p>
        </Card>

        <Card title="Your interviews · next 2 weeks">
          {home.mine.length === 0 ? (
            <EmptyState title="Nothing on your calendar">You&apos;re not on any upcoming panels.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {home.mine.map((i) => (
                <li key={i.id}>
                  <Link href={`/ats/scheduler/interviews/${i.id}`} transitionTypes={NAV_FORWARD} className="flex items-center justify-between gap-3 rounded-lg p-2 text-sm hover:bg-raised">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {i.candidate_name} · {i.stage_name}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {i.starts_at && i.ends_at
                          ? `${dayLabel(zonedParts(i.starts_at, tz).date)}, ${rangeLabel(i.starts_at, i.ends_at, tz)}`
                          : "Waiting for the candidate to pick a time"}
                        {i.room_name ? ` · ${i.room_name}` : ""}
                      </span>
                    </span>
                    {i.status === "scheduled" ? <ModeBadge mode={i.mode} /> : <InterviewStatusBadge status={i.status} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {stats.selfBooked > 0 && (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted">
          <Plane aria-hidden className="size-4 text-brand" />
          {stats.selfBooked} {stats.selfBooked === 1 ? "candidate" : "candidates"} booked their own slot this week, with no back-and-forth.
        </p>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "danger" | "warning" | "success" }) {
  return (
    <div className="glass rounded-2xl p-4">
      <dd
        className={cx(
          "text-3xl font-semibold tabular-nums",
          tone === "danger" && "text-danger",
          tone === "warning" && "text-warning",
          tone === "success" && "text-success",
        )}
      >
        {value}
      </dd>
      <dt className="mt-1 text-xs font-medium text-muted">{label}</dt>
    </div>
  );
}

function QueueItem({ q, scheduler }: { q: QueueRow; scheduler: boolean }) {
  const name = `${q.first_name} ${q.last_name}`;
  const due = q.sla_due_at ? daysUntil(q.sla_due_at) : null;
  const href = q.interview_id ? `/ats/scheduler/interviews/${q.interview_id}` : `/ats/scheduler/book/${q.application_id}`;
  return (
    <li className={cx("rounded-xl border p-3", due !== null && due <= 0 ? "border-danger/50 bg-danger-soft" : "border-line bg-paper")}>
      <div className="flex items-start gap-3">
        <Initials name={name} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            <Link href={`/ats/candidates/${q.candidate_id}`} transitionTypes={NAV_FORWARD} className="hover:underline">
              {name}
            </Link>{" "}
            · {q.stage_name}
          </p>
          <p className="truncate text-xs text-muted">
            {q.job_title}
            {q.requisition_code ? ` · ${q.requisition_code}` : ""}
          </p>
        </div>
      </div>
      {q.candidate_note && (
        <p className="mt-2 rounded-lg bg-raised px-2 py-1 text-xs">
          <span className="text-muted">Candidate: </span>“{q.candidate_note}”
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap gap-1">
          <ModeBadge mode={q.interview_mode} />
          {due !== null && (
            <Badge className={due <= 0 ? "bg-danger-soft text-danger" : due <= 1 ? "bg-warning-soft text-warning" : undefined}>
              {due < 0 ? `SLA ${-due}d over` : due === 0 ? "SLA due today" : `SLA in ${due}d`}
            </Badge>
          )}
          {q.queue_state !== "to_schedule" && <Badge>{QUEUE_STATE_LABELS[q.queue_state]}</Badge>}
        </span>
        {scheduler && (
          <Link href={href} className={q.queue_state === "to_schedule" && due !== null && due <= 0 ? buttonClass.primary : buttonClass.secondary}>
            {q.queue_state === "to_schedule" ? "Find slots" : q.queue_state === "with_candidate" ? "Open" : "Rebook"}
          </Link>
        )}
      </div>
    </li>
  );
}

