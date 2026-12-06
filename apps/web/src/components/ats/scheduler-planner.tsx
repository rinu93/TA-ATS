"use client";

import { Building2, CheckSquare, Laptop, Send, Sparkles, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useActionState, useMemo, useState, useTransition } from "react";

import { bookInterview, changeInterview } from "@/lib/ats/scheduler-actions";
import { ROLE_LABELS, type InterviewMode, type Office, type SchedulingSettings, type StaffRole } from "@/lib/ats/types";
import { buildMessages } from "@/lib/scheduling/messages";
import {
  addDays,
  bestOptions,
  dayLabel,
  durationLabel,
  isoWeekdayOf,
  minutesToTime,
  slotLabel,
  timeToMinutes,
  zonedParts,
  type SuggestedSlot,
} from "@/lib/scheduling/time";

import { Result } from "./scheduler-client";
import { Badge, buttonClass, Card, cx, Initials, inputClass } from "./ui";

export interface PanelPick {
  profile_id: string;
  is_required: boolean;
  focus: string;
}

export interface PlannerProps {
  kind: "book" | "change";
  applicationId: string;
  interviewId?: string;
  company: string;
  candidate: { name: string; first_name: string; url: string };
  jobTitle: string;
  stageName: string;
  settings: SchedulingSettings;
  offices: Office[];
  staff: { id: string; name: string; role: StaffRole; job_title: string | null }[];
  params: {
    mode: InterviewMode;
    duration: number;
    locationId: string | null;
    needScreen: boolean;
    from: string;
    panel: PanelPick[];
  };
  slots: SuggestedSlot[];
  suggestError: string | null;
  meetingUrl?: string | null;
}

const DURATIONS = [30, 45, 60, 90, 120];

export function Planner(props: PlannerProps) {
  const { settings, params, kind } = props;
  const tz = settings.timezone;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [navigating, startNav] = useTransition();
  const [intent, setIntent] = useState<"book" | "offer">("book");
  const [picked, setPicked] = useState<string[]>([]);
  const [focus, setFocus] = useState<Record<string, string>>(
    Object.fromEntries(params.panel.map((p) => [p.profile_id, p.focus])),
  );
  const [adding, setAdding] = useState("");
  const [state, action, pending] = useActionState(kind === "book" ? bookInterview : changeInterview, null);

  const update = (over: Record<string, string | null>) => {
    const q = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(over)) {
      if (v === null || v === "") q.delete(k);
      else q.set(k, v);
    }
    setPicked([]);
    startNav(() => router.replace(`${pathname}?${q.toString()}`, { scroll: false }));
  };
  const setPanel = (panel: PanelPick[]) =>
    update({
      panel: panel.filter((p) => p.is_required).map((p) => p.profile_id).join(",") || null,
      opt: panel.filter((p) => !p.is_required).map((p) => p.profile_id).join(",") || null,
    });

  const office = props.offices.find((o) => o.id === params.locationId) ?? null;
  const staffById = new Map(props.staff.map((s) => [s.id, s]));
  const free = useMemo(() => new Map(props.slots.map((s) => [s.starts_at, s])), [props.slots]);
  const best = useMemo(() => bestOptions(props.slots, tz), [props.slots, tz]);

  // The grid: working days in the 7 days from `from`, rows every slot step.
  const days = Array.from({ length: 7 }, (_, i) => addDays(params.from, i)).filter((d) =>
    settings.work_days.includes(isoWeekdayOf(d)),
  );
  const rows: number[] = [];
  for (let m = timeToMinutes(settings.day_start); m + params.duration <= timeToMinutes(settings.day_end); m += settings.slot_step_minutes) {
    rows.push(m);
  }
  const slotAt = (day: string, minutes: number) =>
    props.slots.find((s) => {
      const p = zonedParts(s.starts_at, tz);
      return p.date === day && p.minutes === minutes;
    });

  const toggle = (iso: string) => {
    if (intent === "book") setPicked((p) => (p[0] === iso ? [] : [iso]));
    else setPicked((p) => (p.includes(iso) ? p.filter((x) => x !== iso) : p.length >= 12 ? p : [...p, iso].sort()));
  };

  const chosen = picked.map((iso) => free.get(iso)).filter(Boolean) as SuggestedSlot[];
  const first = chosen[0] ?? null;
  const panelForMessages = params.panel.map((p) => ({
    name: staffById.get(p.profile_id)?.name ?? "Interviewer",
    focus: focus[p.profile_id] || null,
    is_required: p.is_required,
  }));
  const messages = buildMessages({
    company: props.company,
    candidateFirstName: props.candidate.first_name,
    candidateName: props.candidate.name,
    jobTitle: props.jobTitle,
    stageName: props.stageName,
    mode: params.mode,
    durationMinutes: params.duration,
    timeZone: tz,
    startsAt: intent === "book" ? (first?.starts_at ?? null) : null,
    endsAt: intent === "book" ? (first?.ends_at ?? null) : null,
    officeName: office?.name ?? null,
    officeAddress: office?.address ?? null,
    roomName: first?.room_name ?? null,
    roomFloor: office?.rooms.find((r) => r.id === first?.room_id)?.floor ?? null,
    meetingUrl: props.meetingUrl ?? null,
    panel: panelForMessages,
    selfScheduleUrl: intent === "offer" ? "(your link appears after you send)" : null,
    candidateUrl: props.candidate.url,
  });

  const canEditSetup = kind === "book";

  return (
    <div className="grid gap-6 xl:grid-cols-[20rem_minmax(0,1fr)_22rem]">
      {/* ------------------------------------------------ setup */}
      <Card className="self-start">
        <div className="space-y-5 text-sm">
          <Section title="Interview mode">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-raised p-1">
              {(["f2f", "virtual"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={!canEditSetup}
                  onClick={() =>
                    update({
                      mode: m,
                      loc: m === "f2f" ? (params.locationId ?? props.offices.find((o) => o.is_headquarters)?.id ?? null) : null,
                    })
                  }
                  aria-pressed={params.mode === m}
                  className={cx(
                    "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 font-medium",
                    params.mode === m ? "bg-surface shadow-sm" : "text-muted hover:text-ink",
                  )}
                >
                  {m === "f2f" ? <Building2 aria-hidden className="size-4" /> : <Laptop aria-hidden className="size-4" />}
                  {m === "f2f" ? "Face to face" : "Virtual"}
                </button>
              ))}
            </div>
          </Section>

          {params.mode === "f2f" && (
            <Section title="Location">
              <select
                disabled={!canEditSetup}
                value={params.locationId ?? ""}
                onChange={(e) => update({ loc: e.target.value })}
                className={inputClass}
                aria-label="Office"
              >
                {props.offices
                  .filter((o) => o.rooms.some((r) => r.is_active))
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
              </select>
              <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  disabled={!canEditSetup}
                  checked={params.needScreen}
                  onChange={(e) => update({ screen: e.target.checked ? "1" : null })}
                  className="accent-[var(--brand)]"
                />
                Needs a room with a screen
              </label>
            </Section>
          )}

          <Section title="Duration">
            <div className="flex flex-wrap gap-1 rounded-xl bg-raised p-1">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={!canEditSetup}
                  aria-pressed={params.duration === d}
                  onClick={() => update({ dur: String(d) })}
                  className={cx(
                    "flex-1 rounded-lg px-2 py-1.5 text-xs font-medium",
                    params.duration === d ? "bg-surface shadow-sm" : "text-muted hover:text-ink",
                  )}
                >
                  {durationLabel(d)}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Panel">
            <ul className="space-y-2">
              {params.panel.map((p) => {
                const person = staffById.get(p.profile_id);
                return (
                  <li key={p.profile_id} className="rounded-lg border border-line bg-paper p-2">
                    <div className="flex items-center gap-2">
                      <Initials name={person?.name ?? "?"} className="size-7 text-[10px]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{person?.name ?? "Unknown"}</span>
                        <span className="block truncate text-[11px] text-muted">
                          {person ? (person.job_title ?? ROLE_LABELS[person.role]) : ""}
                        </span>
                      </span>
                      {canEditSetup && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPanel(params.panel.map((x) => (x.profile_id === p.profile_id ? { ...x, is_required: !x.is_required } : x)))
                            }
                            className={cx("rounded-md px-1.5 py-0.5 text-[11px]", p.is_required ? "bg-brand-soft text-ink" : "bg-raised text-muted")}
                            title="Required interviewers must be free. Optional ones are invited if they can make it."
                          >
                            {p.is_required ? "Required" : "Optional"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${person?.name}`}
                            onClick={() => setPanel(params.panel.filter((x) => x.profile_id !== p.profile_id))}
                            className="text-muted hover:text-danger"
                          >
                            <X aria-hidden className="size-4" />
                          </button>
                        </>
                      )}
                    </div>
                    {canEditSetup && (
                      <input
                        value={focus[p.profile_id] ?? ""}
                        onChange={(e) => setFocus({ ...focus, [p.profile_id]: e.target.value })}
                        maxLength={120}
                        placeholder="Focus, e.g. system design"
                        aria-label={`Focus for ${person?.name}`}
                        className={cx(inputClass, "mt-2 py-1 text-xs")}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {canEditSetup && (
              <select
                value={adding}
                onChange={(e) => {
                  const id = e.target.value;
                  setAdding("");
                  if (id) setPanel([...params.panel, { profile_id: id, is_required: true, focus: "" }]);
                }}
                className={cx(inputClass, "mt-2")}
                aria-label="Add an interviewer"
              >
                <option value="">+ Add or swap an interviewer</option>
                {props.staff
                  .filter((s) => !params.panel.some((p) => p.profile_id === s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {ROLE_LABELS[s.role]}
                    </option>
                  ))}
              </select>
            )}
          </Section>

          <Section title="Rules">
            <ul className="space-y-1 text-xs text-muted">
              <li>✓ {settings.buffer_minutes} min buffer between interviews</li>
              <li>✓ Max {settings.max_per_interviewer_per_day} interviews per interviewer a day</li>
              <li>✓ {settings.day_start}–{settings.day_end}, {settings.min_notice_hours}h notice, time away respected</li>
              {params.mode === "f2f" && <li>✓ Rooms are never double-booked</li>}
            </ul>
          </Section>
        </div>
      </Card>

      {/* ------------------------------------------------ availability */}
      <div className="min-w-0 space-y-6">
        <Card
          title={
            <span className="flex items-center gap-2">
              Panel availability <span className="text-xs font-normal text-muted">{tz.replace("_", " ")}</span>
            </span>
          }
          actions={
            <span className="flex items-center gap-1 text-xs">
              <button type="button" onClick={() => update({ from: addDays(params.from, -7) })} className={buttonClass.ghost} aria-label="Previous week">
                ‹
              </button>
              <span className="tabular-nums">
                {dayLabel(params.from)} – {dayLabel(addDays(params.from, 6))}
              </span>
              <button type="button" onClick={() => update({ from: addDays(params.from, 7) })} className={buttonClass.ghost} aria-label="Next week">
                ›
              </button>
            </span>
          }
        >
          <div className={cx("transition-opacity", navigating && "opacity-50")} aria-busy={navigating}>
            {params.panel.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Add at least one interviewer to see free times.</p>
            ) : props.suggestError ? (
              <p role="alert" className="py-10 text-center text-sm text-danger">{props.suggestError}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] border-separate border-spacing-1 text-xs">
                  <thead>
                    <tr>
                      <th className="w-14" />
                      {days.map((d) => (
                        <th key={d} className="font-medium text-muted">
                          {dayLabel(d).split(" ").slice(0, 2).join(" ")}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m}>
                        <th className="pr-1 text-right font-normal text-muted tabular-nums">{minutesToTime(m)}</th>
                        {days.map((d) => {
                          const s = slotAt(d, m);
                          const on = s ? picked.includes(s.starts_at) : false;
                          return (
                            <td key={d} className="p-0">
                              {s ? (
                                <button
                                  type="button"
                                  onClick={() => toggle(s.starts_at)}
                                  aria-pressed={on}
                                  title={`${slotLabel(s.starts_at, tz)}${s.room_name ? ` · ${s.room_name}` : ""}`}
                                  className={cx(
                                    "h-7 w-full rounded-md text-[11px] font-semibold",
                                    on ? "bg-brand text-brand-foreground" : "bg-success-soft text-transparent hover:text-ink hover:ring-1 hover:ring-success",
                                  )}
                                >
                                  {on ? minutesToTime(m) : minutesToTime(m)}
                                </button>
                              ) : (
                                <span aria-hidden className="block h-7 rounded-md bg-[repeating-linear-gradient(135deg,transparent_0_4px,var(--line)_4px_6px)]" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-success-soft" /> Required panel free{params.mode === "f2f" ? " + room" : ""}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-[repeating-linear-gradient(135deg,transparent_0_2px,var(--line)_2px_4px)]" /> Busy, away, at cap, or outside hours</span>
                </p>
                {props.slots.length === 0 && (
                  <p className="mt-3 text-sm text-warning">No time works for the whole required panel this week. Try next week, make someone optional, or swap an interviewer.</p>
                )}
              </div>
            )}
          </div>
        </Card>

        {best.length > 0 && (
          <Card
            title={
              <span className="flex items-center gap-2">
                <Sparkles aria-hidden className="size-4 text-brand" /> Best options · ranked for TAT and panel load
              </span>
            }
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {best.map((b) => {
                const on = picked.includes(b.slot.starts_at);
                return (
                  <button
                    key={b.slot.starts_at}
                    type="button"
                    onClick={() => toggle(b.slot.starts_at)}
                    aria-pressed={on}
                    className={cx("rounded-xl border p-3 text-left text-sm", on ? "border-brand bg-brand-soft" : "border-line bg-paper hover:border-brand/60")}
                  >
                    <span className="block font-semibold">{slotLabel(b.slot.starts_at, tz)}</span>
                    <span className="block text-xs text-muted">
                      {zonedParts(b.slot.ends_at, tz).time} end{b.slot.room_name ? ` · ${b.slot.room_name}` : ""}
                    </span>
                    <span className="mt-1 block text-xs text-muted">
                      Panel has {b.slot.panel_load} {b.slot.panel_load === 1 ? "interview" : "interviews"} that week
                    </span>
                    <span className="mt-1 block text-xs font-medium text-success">{b.reason}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      {/* ------------------------------------------------ send */}
      <div className="space-y-6">
        <Card title="How to book">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-raised p-1 text-sm">
            <button
              type="button"
              aria-pressed={intent === "book"}
              onClick={() => {
                setIntent("book");
                setPicked((p) => p.slice(0, 1));
              }}
              className={cx("rounded-lg px-2 py-1.5 font-medium", intent === "book" ? "bg-surface shadow-sm" : "text-muted")}
            >
              Book a time
            </button>
            <button
              type="button"
              aria-pressed={intent === "offer"}
              onClick={() => setIntent("offer")}
              className={cx("rounded-lg px-2 py-1.5 font-medium", intent === "offer" ? "bg-surface shadow-sm" : "text-muted")}
            >
              Candidate picks
            </button>
          </div>
          <p className="mt-3 text-xs text-muted">
            {intent === "book"
              ? "Pick one free time. The interview is booked straight away."
              : `Tick up to 12 times. The candidate gets a link to choose one; it stays open ${settings.self_schedule_hold_hours}h, and taken times disappear.`}
          </p>
          {chosen.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1">
              {chosen.map((s) => (
                <li key={s.starts_at}>
                  <Badge className="bg-brand-soft text-ink">{slotLabel(s.starts_at, tz)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="What gets sent">
          {messages.length === 0 ? (
            <p className="text-sm text-muted">Choose a time to preview the messages.</p>
          ) : (
            <ul className="space-y-3">
              {messages.map((m) => (
                <li key={m.audience} className="rounded-xl border border-line bg-paper p-3">
                  <p className="text-[11px] font-semibold tracking-wider text-brand uppercase">
                    {m.audience} · {m.channel}
                  </p>
                  <p className="mt-1 text-sm font-medium">{m.subject}</p>
                  <p className="mt-1 line-clamp-4 text-xs whitespace-pre-line text-muted">{m.body}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted">You can copy each message from the interview page. Automatic sending comes with Templates.</p>
        </Card>

        <Card title="The tool will also">
          <ul className="space-y-2 text-sm">
            {params.mode === "f2f" && <Done>Hold {first?.room_name ?? "the smallest free room"} for the interview</Done>}
            <Done>Check the required panel is still free at the moment of booking</Done>
            <Done>Set the candidate&apos;s interview mode to {params.mode === "f2f" ? "face to face" : "virtual"}</Done>
            <Done>Take {props.candidate.first_name} off the scheduling queue</Done>
            <Done>Give you a calendar file for the panel</Done>
          </ul>
          <form action={action} className="mt-4 space-y-3">
            <input type="hidden" name="application_id" value={props.applicationId} />
            {props.interviewId && <input type="hidden" name="interview_id" value={props.interviewId} />}
            <input type="hidden" name="intent" value={intent} />
            <input type="hidden" name="mode" value={params.mode} />
            <input type="hidden" name="duration" value={params.duration} />
            <input type="hidden" name="location_id" value={params.locationId ?? ""} />
            {params.needScreen && <input type="hidden" name="need_screen" value="on" />}
            <input
              type="hidden"
              name="panel"
              value={JSON.stringify(params.panel.map((p) => ({ ...p, focus: focus[p.profile_id] ?? "" })))}
            />
            {picked.map((iso) => (
              <input key={iso} type="hidden" name="slot" value={iso} />
            ))}
            {kind === "book" && params.mode === "virtual" && (
              <div>
                <label htmlFor="meeting_url" className="mb-1 block text-xs font-medium">Video link <span className="font-normal text-muted">optional</span></label>
                <input id="meeting_url" name="meeting_url" type="url" placeholder="https://meet.google.com/…" className={inputClass} />
              </div>
            )}
            {kind === "book" && (
              <div>
                <label htmlFor="notes" className="mb-1 block text-xs font-medium">Notes for the panel <span className="font-normal text-muted">optional</span></label>
                <textarea id="notes" name="notes" rows={2} maxLength={5000} className={inputClass} />
              </div>
            )}
            <button type="submit" disabled={pending || picked.length === 0 || params.panel.length === 0} className={cx(buttonClass.primary, "w-full py-2.5")}>
              {intent === "book" ? <CheckSquare aria-hidden className="size-4" /> : <Send aria-hidden className="size-4" />}
              {pending
                ? "Saving…"
                : intent === "book"
                  ? first
                    ? `${kind === "book" ? "Book" : "Move to"} ${slotLabel(first.starts_at, tz)}`
                    : "Pick a time"
                  : picked.length
                    ? `Send ${picked.length} ${picked.length === 1 ? "time" : "times"} to ${props.candidate.first_name}`
                    : "Tick the times to offer"}
            </button>
            <Result state={state} />
          </form>
        </Card>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Done({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded bg-success text-[10px] text-paper">✓</span>
      <span>{children}</span>
    </li>
  );
}
