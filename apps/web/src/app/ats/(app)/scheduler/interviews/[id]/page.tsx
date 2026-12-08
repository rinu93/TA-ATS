import { AlertTriangle, CalendarPlus, Clock, Link as LinkIcon, MapPin, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CopyButton, OutcomeForm } from "@/components/ats/scheduler-client";
import { InterviewStatusBadge, ModeBadge } from "@/components/ats/scheduler-ui";
import { Planner } from "@/components/ats/scheduler-planner";
import { Badge, buttonClass, Card, Initials, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getInterview, getSchedulingSetup, suggestSlots } from "@/lib/ats/scheduler";
import { canSchedule, ROLE_LABELS } from "@/lib/ats/types";
import { buildMessages, COMPANY } from "@/lib/scheduling/messages";
import { addDays, durationLabel, isoWeekdayOf, rangeLabel, slotLabel, zonedParts } from "@/lib/scheduling/time";
import { siteUrl } from "@/lib/site";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Interview" };

export default function InterviewPage({ params, searchParams }: PageProps<"/ats/scheduler/interviews/[id]">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <InterviewDetail params={params} searchParams={searchParams} />
    </PageReveal>
  );
}

const DONE: Record<string, string> = {
  booked: "Booked. The room is held and the panel's time is blocked.",
  offered: "Times sent. Copy the candidate message below and send it; the link updates this page when they pick.",
  moved: "Moved to the new time. Let the candidate and the panel know with the messages below.",
};

function param(v: string | string[] | undefined): string | null {
  return typeof v === "string" ? v : null;
}

async function InterviewDetail({ params, searchParams }: PageProps<"/ats/scheduler/interviews/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [staff, found, setup, sp] = await Promise.all([getStaff(), getInterview(id), getSchedulingSetup(), searchParams]);
  if (!found) notFound();
  const { interview: iv, conflicts } = found;
  const tz = setup.settings.timezone;
  const scheduler = canSchedule(staff.role);
  const isPanelist = iv.panel.some((p) => p.profile_id === staff.id);
  const now = new Date().toISOString();
  const started = !!iv.starts_at && iv.starts_at <= now;
  const open = iv.status === "awaiting_candidate" || (iv.status === "scheduled" && !started);
  const selfLink = iv.self_schedule_token ? `${siteUrl()}/schedule/${iv.self_schedule_token}` : null;
  const office = setup.offices.find((o) => o.id === iv.location_id) ?? null;
  const done = DONE[param(sp.done) ?? ""];
  const changing = scheduler && open && param(sp.change) === "1";

  const messages = buildMessages({
    company: COMPANY,
    candidateFirstName: iv.candidate_name.split(" ")[0],
    candidateName: iv.candidate_name,
    jobTitle: iv.job_title,
    stageName: iv.stage_name ?? "interview",
    mode: iv.mode,
    durationMinutes: iv.duration_minutes,
    timeZone: tz,
    startsAt: iv.status === "scheduled" ? iv.starts_at : null,
    endsAt: iv.status === "scheduled" ? iv.ends_at : null,
    officeName: iv.location_name,
    officeAddress: iv.location_address,
    roomName: iv.room_name,
    roomFloor: iv.room_floor,
    meetingUrl: iv.meeting_url,
    panel: iv.panel.map((p) => ({ name: p.name, focus: p.focus, is_required: p.is_required })),
    selfScheduleUrl: iv.status === "awaiting_candidate" || iv.status === "scheduled" ? selfLink : null,
    candidateUrl: `${siteUrl()}/ats/candidates/${iv.candidate_id}`,
  });

  let planner = null;
  if (changing) {
    const today = zonedParts(new Date(), tz).date;
    let from = param(sp.from);
    if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from) || from < today) from = today;
    for (let i = 0; i < 7 && !setup.settings.work_days.includes(isoWeekdayOf(from)); i++) from = addDays(from, 1);
    const panel = iv.panel.map((p) => ({ profile_id: p.profile_id, is_required: p.is_required, focus: p.focus ?? "" }));
    const { slots, error } = await suggestSlots({
      panel: panel.filter((p) => p.is_required).map((p) => p.profile_id),
      duration: iv.duration_minutes,
      locationId: iv.mode === "f2f" ? iv.location_id : null,
      needScreen: false,
      from,
      days: 7,
      excludeInterview: iv.id,
    });
    planner = (
      <Planner
        kind="change"
        applicationId={iv.application_id}
        interviewId={iv.id}
        company={COMPANY}
        candidate={{ name: iv.candidate_name, first_name: iv.candidate_name.split(" ")[0], url: `${siteUrl()}/ats/candidates/${iv.candidate_id}` }}
        jobTitle={iv.job_title}
        stageName={iv.stage_name ?? "interview"}
        settings={setup.settings}
        offices={setup.offices}
        staff={iv.panel.map((p) => ({ id: p.profile_id, name: p.name, role: p.role ?? "interviewer", job_title: p.job_title }))}
        params={{ mode: iv.mode, duration: iv.duration_minutes, locationId: iv.location_id, needScreen: false, from, panel }}
        slots={slots}
        suggestError={error}
        meetingUrl={iv.meeting_url}
      />
    );
  }

  return (
    <>
      <PageHeader
        back={{ href: "/ats/scheduler", label: "Scheduler" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {iv.stage_name ?? "Interview"} · {iv.candidate_name}
            <InterviewStatusBadge status={iv.status} />
          </span>
        }
        description={
          <>
            <Link href={`/ats/candidates/${iv.candidate_id}`} transitionTypes={NAV_FORWARD} className="hover:text-ink hover:underline">
              {iv.job_title}
              {iv.requisition_code ? ` · ${iv.requisition_code}` : ""}
            </Link>
          </>
        }
        actions={
          <>
            {iv.status === "scheduled" && iv.starts_at && (
              <a href={`/ats/scheduler/interviews/${iv.id}/ics`} className={buttonClass.secondary}>
                <CalendarPlus aria-hidden className="size-4" /> Calendar file
              </a>
            )}
            {scheduler && open && !changing && (
              <Link href={`/ats/scheduler/interviews/${iv.id}?change=1`} className={buttonClass.primary}>
                {iv.status === "scheduled" ? "Reschedule" : "Change times"}
              </Link>
            )}
            {changing && (
              <Link href={`/ats/scheduler/interviews/${iv.id}`} className={buttonClass.ghost}>
                Close planner
              </Link>
            )}
          </>
        }
      />

      {done && (
        <p role="status" className="mb-6 rounded-xl border border-success/40 bg-success-soft px-4 py-3 text-sm">
          ✓ {done}
        </p>
      )}

      {conflicts.length > 0 && (
        <div role="alert" className="mb-6 rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle aria-hidden className="size-4 text-danger" /> This interview clashes
          </p>
          <ul className="mt-1 list-disc pl-6">
            {conflicts.map((c, i) => (
              <li key={i}>
                {c.kind === "time_away"
                  ? `${c.person} is away${c.reason ? ` (${c.reason})` : ""}.`
                  : `${c.person} has another interview at ${slotLabel(c.starts_at, tz)}.`}{" "}
                {c.other_interview_id && c.other_interview_id !== iv.id && (
                  <Link href={`/ats/scheduler/interviews/${c.other_interview_id}`} className="underline">
                    Open it
                  </Link>
                )}
                {c.other_interview_id === iv.id && (
                  <Link href={`/ats/scheduler/interviews/${c.interview_id}`} className="underline">
                    Open it
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {planner && <div className="mb-8">{planner}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <Card title="Details">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  <Clock aria-hidden className="size-3.5" /> When
                </dt>
                <dd className="mt-1 font-medium">
                  {iv.starts_at && iv.ends_at ? (
                    <>
                      {slotLabel(iv.starts_at, tz).split(",")[0]}, {rangeLabel(iv.starts_at, iv.ends_at, tz)}
                    </>
                  ) : iv.status === "awaiting_candidate" ? (
                    `Candidate is choosing from ${iv.offered_slots.length} ${iv.offered_slots.length === 1 ? "time" : "times"}`
                  ) : (
                    "Not set"
                  )}
                  <span className="block text-xs font-normal text-muted">{durationLabel(iv.duration_minutes)}</span>
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  {iv.mode === "f2f" ? <MapPin aria-hidden className="size-3.5" /> : <Video aria-hidden className="size-3.5" />} Where
                </dt>
                <dd className="mt-1 font-medium">
                  <ModeBadge mode={iv.mode} office={iv.location_name} />
                  {iv.mode === "f2f" ? (
                    <span className="mt-1 block text-xs font-normal text-muted">
                      {[iv.room_name, iv.room_floor].filter(Boolean).join(", ") || "Room picked at booking"}
                      {office?.address ? ` · ${office.address}` : ""}
                    </span>
                  ) : iv.meeting_url ? (
                    <a href={iv.meeting_url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-brand underline">
                      {iv.meeting_url}
                    </a>
                  ) : (
                    <span className="mt-1 block text-xs font-normal text-muted">Video link to be added</span>
                  )}
                </dd>
              </div>
            </dl>
            {iv.status === "awaiting_candidate" && iv.offered_slots.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-muted">Offered times</p>
                <ul className="mt-1 flex flex-wrap gap-1">
                  {iv.offered_slots.map((s) => (
                    <li key={s}>
                      <Badge className="bg-raised text-ink">{slotLabel(s, tz)}</Badge>
                    </li>
                  ))}
                </ul>
                {iv.self_schedule_expires_at && (
                  <p className="mt-2 text-xs text-muted">
                    Link {iv.self_schedule_expires_at < now ? "expired" : "open until"} {slotLabel(iv.self_schedule_expires_at, tz)}
                  </p>
                )}
              </div>
            )}
            {iv.candidate_note && (
              <p className="mt-4 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
                <span className="font-semibold">{iv.candidate_name.split(" ")[0]} asked for other times:</span> {iv.candidate_note}
              </p>
            )}
            {iv.booked_by_candidate && <p className="mt-4 text-xs text-muted">The candidate picked this time themselves.</p>}
            {iv.notes && <p className="mt-4 text-sm whitespace-pre-line">{iv.notes}</p>}
            {iv.cancel_reason && <p className="mt-4 text-sm text-muted">Cancelled: {iv.cancel_reason}</p>}
          </Card>

          <Card title="What to send">
            {messages.length === 0 ? (
              <p className="text-sm text-muted">Nothing to send for an interview in this state.</p>
            ) : (
              <ul className="space-y-3">
                {messages.map((m) => (
                  <li key={m.audience} className="rounded-xl border border-line bg-paper p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[11px] font-semibold tracking-wider text-brand uppercase">
                        {m.audience} · {m.channel}
                      </p>
                      <CopyButton text={`${m.subject}\n\n${m.body}`} />
                    </div>
                    <p className="mt-1 text-sm font-medium">{m.subject}</p>
                    <p className="mt-1 text-xs whitespace-pre-line text-muted">{m.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Panel">
            <ul className="space-y-3">
              {iv.panel.map((p) => (
                <li key={p.profile_id} className="flex items-center gap-3 text-sm">
                  <Initials name={p.name} className="size-8 text-[11px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {p.name}
                      {p.profile_id === staff.id && <span className="font-normal text-muted"> (you)</span>}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {p.focus ?? p.job_title ?? (p.role ? ROLE_LABELS[p.role] : "")}
                    </span>
                  </span>
                  {!p.is_required && <Badge className="bg-raised text-muted">Optional</Badge>}
                </li>
              ))}
            </ul>
          </Card>

          {selfLink && scheduler && (iv.status === "awaiting_candidate" || iv.status === "scheduled") && (
            <Card title="Candidate link">
              <p className="flex items-center gap-2 text-xs break-all text-muted">
                <LinkIcon aria-hidden className="size-3.5 shrink-0" /> {selfLink}
              </p>
              <div className="mt-2 flex gap-2">
                <CopyButton text={selfLink} label="Copy link" />
                <a href={selfLink} target="_blank" rel="noreferrer" className={buttonClass.ghost}>
                  Preview
                </a>
              </div>
              <p className="mt-2 text-xs text-muted">
                {iv.status === "awaiting_candidate"
                  ? "The candidate picks one of the offered times here."
                  : "The candidate can see the details and move it up to 24 hours before."}
              </p>
            </Card>
          )}

          <Card title="Outcome">
            <OutcomeForm
              interviewId={iv.id}
              canSchedule={scheduler}
              isPanelist={isPanelist}
              started={started}
              status={iv.status}
            />
            {iv.status === "scheduled" && !started && (
              <p className="mt-3 text-xs text-muted">You can mark it completed once it has started.</p>
            )}
            {(iv.status === "completed" || iv.status === "no_show" || iv.status === "cancelled") && (
              <p className="text-sm text-muted">
                {iv.status === "completed"
                  ? "Done. Feedback goes on the candidate's profile."
                  : iv.status === "no_show"
                    ? "The candidate didn't attend. Book again from the candidate's profile if they're still in process."
                    : "Cancelled."}
              </p>
            )}
            {iv.status !== "scheduled" && iv.status !== "awaiting_candidate" && (
              <Link href={`/ats/candidates/${iv.candidate_id}`} transitionTypes={NAV_FORWARD} className={`${buttonClass.secondary} mt-3`}>
                Open candidate
              </Link>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
