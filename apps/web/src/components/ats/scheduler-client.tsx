"use client";

import { Check, Copy, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";

import type { ActionResult } from "@/lib/ats/actions";
import {
  addTimeAway,
  applyFix,
  removeTimeAway,
  saveRoom,
  saveSchedulingRules,
  setInterviewOutcome,
} from "@/lib/ats/scheduler-actions";
import type { InterviewRoom, Office, SchedulingSettings } from "@/lib/ats/types";

import { buttonClass, cx, inputClass } from "./ui";

export function Result({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return state.ok ? (
    <p role="status" className="text-sm text-success">{state.message ?? "Saved."}</p>
  ) : (
    <p role="alert" className="text-sm text-danger">{state.error}</p>
  );
}

export function ApplyFixButton({ interviewId, startsAt }: { interviewId: string; startsAt: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await applyFix(interviewId, startsAt);
            setError(r.ok ? null : r.error);
          })
        }
        className={buttonClass.primary}
      >
        {pending ? "Moving…" : "Apply"}
      </button>
    </span>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className={buttonClass.ghost}
    >
      {copied ? <Check aria-hidden className="size-4 text-success" /> : <Copy aria-hidden className="size-4" />}
      {copied ? "Copied" : label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Outcome: completed / no-show / cancel
// ---------------------------------------------------------------------------
export function OutcomeForm({
  interviewId,
  canSchedule,
  isPanelist,
  started,
  status,
}: {
  interviewId: string;
  canSchedule: boolean;
  isPanelist: boolean;
  started: boolean;
  status: string;
}) {
  const [state, action, pending] = useActionState(setInterviewOutcome, null);
  const [cancelling, setCancelling] = useState(false);
  const upcoming = status === "scheduled" || status === "awaiting_candidate";
  const canComplete = started && (canSchedule || isPanelist) && status === "scheduled";
  if (!canComplete && !(canSchedule && (upcoming || (started && status !== "cancelled")))) return null;

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="interview_id" value={interviewId} />
      <div className="flex flex-wrap gap-2">
        {canComplete && (
          <button name="status" value="completed" disabled={pending} className={buttonClass.primary}>
            Mark completed
          </button>
        )}
        {canSchedule && started && status !== "cancelled" && status !== "no_show" && (
          <button name="status" value="no_show" disabled={pending} className={buttonClass.secondary}>
            Candidate didn&apos;t show
          </button>
        )}
        {canSchedule && upcoming && !cancelling && (
          <button type="button" onClick={() => setCancelling(true)} className={buttonClass.danger}>
            Cancel interview
          </button>
        )}
      </div>
      {cancelling && (
        <div className="space-y-2 rounded-xl border border-danger/40 p-3">
          <label htmlFor="reason" className="block text-sm font-medium">Why is it cancelled?</label>
          <input id="reason" name="reason" maxLength={500} placeholder="For example: role on hold" className={inputClass} />
          <div className="flex gap-2">
            <button name="status" value="cancelled" disabled={pending} className={buttonClass.danger}>
              {pending ? "Cancelling…" : "Cancel interview"}
            </button>
            <button type="button" onClick={() => setCancelling(false)} className={buttonClass.ghost}>
              Keep it
            </button>
          </div>
        </div>
      )}
      <Result state={state} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Time away
// ---------------------------------------------------------------------------
export function TimeAwayForm({
  people,
  me,
  today,
}: {
  people: { id: string; name: string }[] | null;
  me: string;
  today: string;
}) {
  const [state, action, pending] = useActionState(addTimeAway, null);
  const [allDay, setAllDay] = useState(true);
  return (
    <form action={action} className="space-y-4">
      {people && (
        <div>
          <label htmlFor="profile_id" className="mb-1 block text-sm font-medium">Who</label>
          <select id="profile_id" name="profile_id" defaultValue={me} className={inputClass}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === me ? `${p.name} (you)` : p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="all_day" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="accent-[var(--brand)]" />
        Whole days
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="from_date" className="mb-1 block text-sm font-medium">From</label>
          <div className="flex gap-2">
            <input id="from_date" name="from_date" type="date" required min={today} defaultValue={today} className={inputClass} />
            {!allDay && <input name="from_time" type="time" required defaultValue="10:00" aria-label="From time" className={inputClass} />}
          </div>
        </div>
        <div>
          <label htmlFor="to_date" className="mb-1 block text-sm font-medium">To</label>
          <div className="flex gap-2">
            <input id="to_date" name="to_date" type="date" required min={today} defaultValue={today} className={inputClass} />
            {!allDay && <input name="to_time" type="time" required defaultValue="13:00" aria-label="To time" className={inputClass} />}
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="reason" className="mb-1 block text-sm font-medium">Reason <span className="font-normal text-muted">optional, visible to the team</span></label>
        <input id="reason" name="reason" maxLength={200} placeholder="Leave, travel, focus time" className={inputClass} />
      </div>
      <div className="flex items-center justify-end gap-3">
        <Result state={state} />
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Adding…" : "Add time away"}
        </button>
      </div>
    </form>
  );
}

export function RemoveTimeAwayButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label="Remove"
      disabled={pending}
      onClick={() => start(async () => void (await removeTimeAway(id)))}
      className={buttonClass.ghost}
    >
      <Trash2 aria-hidden className="size-4" />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Settings (admins)
// ---------------------------------------------------------------------------
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function SchedulingRulesForm({ settings }: { settings: SchedulingSettings }) {
  const [state, action, pending] = useActionState(saveSchedulingRules, null);
  const num = (name: keyof SchedulingSettings, label: string, min: number, max: number, hint: string) => (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">
        {label} <span className="font-normal text-muted">{hint}</span>
      </label>
      <input id={name} name={name} type="number" min={min} max={max} required defaultValue={settings[name] as number} className={inputClass} />
    </div>
  );
  return (
    <form action={action} className="space-y-4">
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Working days</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm">
              <input type="checkbox" name="work_days" value={i + 1} defaultChecked={settings.work_days.includes(i + 1)} className="accent-[var(--brand)]" />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="day_start" className="mb-1 block text-sm font-medium">Day starts</label>
          <input id="day_start" name="day_start" type="time" required defaultValue={settings.day_start} className={inputClass} />
        </div>
        <div>
          <label htmlFor="day_end" className="mb-1 block text-sm font-medium">Day ends</label>
          <input id="day_end" name="day_end" type="time" required defaultValue={settings.day_end} className={inputClass} />
        </div>
        {num("slot_step_minutes", "Slot steps", 15, 120, "minutes")}
        {num("buffer_minutes", "Buffer", 0, 120, "minutes between")}
        {num("max_per_interviewer_per_day", "Daily cap", 1, 12, "per interviewer")}
        {num("min_notice_hours", "Notice", 0, 168, "hours")}
        {num("self_schedule_hold_hours", "Link valid for", 1, 336, "hours")}
      </div>
      <p className="text-xs text-muted">Times are in {settings.timezone}.</p>
      <div className="flex items-center justify-end gap-3">
        <Result state={state} />
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : "Save rules"}
        </button>
      </div>
    </form>
  );
}

export function RoomForm({ offices, room }: { offices: Office[]; room?: InterviewRoom }) {
  const [state, action, pending] = useActionState(saveRoom, null);
  return (
    <form action={action} className={cx("grid items-end gap-2 sm:grid-cols-[1.2fr_1fr_0.8fr_0.6fr_auto_auto_auto]", room && "border-t border-line pt-2")}>
      {room && <input type="hidden" name="id" value={room.id} />}
      <input name="name" required maxLength={80} defaultValue={room?.name} placeholder="Room name" aria-label="Room name" className={inputClass} />
      <select name="location_id" required defaultValue={room?.location_id ?? offices.find((o) => o.is_headquarters)?.id} aria-label="Office" className={inputClass}>
        {offices.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
      <input name="floor" maxLength={40} defaultValue={room?.floor ?? ""} placeholder="Floor" aria-label="Floor" className={inputClass} />
      <input name="seats" type="number" min={1} max={100} required defaultValue={room?.seats ?? 4} aria-label="Seats" className={inputClass} />
      <label className="flex items-center gap-1.5 text-sm whitespace-nowrap">
        <input type="checkbox" name="has_screen" defaultChecked={room?.has_screen} className="accent-[var(--brand)]" /> Screen
      </label>
      {room ? (
        <label className="flex items-center gap-1.5 text-sm whitespace-nowrap">
          <input type="checkbox" name="is_active" defaultChecked={room.is_active} className="accent-[var(--brand)]" /> In use
        </label>
      ) : (
        <span />
      )}
      <button type="submit" disabled={pending} className={room ? buttonClass.secondary : buttonClass.primary}>
        {pending ? "Saving…" : room ? "Save" : "Add room"}
      </button>
      {state && !state.ok && <p role="alert" className="text-sm text-danger sm:col-span-7">{state.error}</p>}
    </form>
  );
}
