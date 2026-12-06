"use client";

import { useActionState, useState } from "react";

import { bookSelfSchedule, requestOtherTimes } from "@/lib/scheduling/public-actions";
import { dayLabel, slotLabel, zonedParts } from "@/lib/scheduling/time";

const button =
  "inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition disabled:opacity-50";

export function SlotPicker({
  token,
  slots,
  timeZone,
  firstName,
  rescheduling,
}: {
  token: string;
  slots: string[];
  timeZone: string;
  firstName: string;
  rescheduling: boolean;
}) {
  const days = [...new Set(slots.map((s) => zonedParts(s, timeZone).date))];
  const [day, setDay] = useState(days[0] ?? "");
  const [picked, setPicked] = useState<string | null>(null);
  const [state, action, pending] = useActionState(bookSelfSchedule, null);
  const daySlots = slots.filter((s) => zonedParts(s, timeZone).date === day);

  if (slots.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-5 text-sm">
        {rescheduling
          ? "There are no other offered times left. Reply to the recruiter's message and they'll find another."
          : "All the times we offered have been taken. Tell us what suits you below and we'll send new ones."}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      {picked && <input type="hidden" name="starts_at" value={picked} />}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">1. Pick a day</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => {
            const count = slots.filter((s) => zonedParts(s, timeZone).date === d).length;
            const on = d === day;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setDay(d);
                  setPicked(null);
                }}
                className={`rounded-2xl border px-4 py-2 text-left text-sm ${on ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-brand/60"}`}
              >
                <span className="block font-semibold">{dayLabel(d)}</span>
                <span className="block text-xs text-muted">
                  {count} {count === 1 ? "time" : "times"}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">2. Pick a time ({timeZone === "Asia/Kolkata" ? "IST" : timeZone})</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {daySlots.map((s) => {
            const on = picked === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(s)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold tabular-nums ${on ? "border-brand bg-brand text-brand-foreground" : "border-line bg-surface hover:border-brand/60"}`}
              >
                {zonedParts(s, timeZone).time}
              </button>
            );
          })}
        </div>
      </fieldset>
      <button type="submit" disabled={!picked || pending} className={`${button} w-full bg-brand text-brand-foreground sm:w-auto`}>
        {pending ? "Booking…" : picked ? `Confirm ${slotLabel(picked, timeZone)}` : `Choose a time, ${firstName}`}
      </button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function OtherTimesForm({ token, sent }: { token: string; sent: string | null }) {
  const [state, action, pending] = useActionState(requestOtherTimes, null);
  const [open, setOpen] = useState(false);
  if (sent || state?.ok) {
    return (
      <p role="status" className="rounded-2xl border border-line bg-surface p-4 text-sm">
        Thanks, we&apos;ve passed this on: “{sent ?? "your message"}”. The recruiter will send you new times.
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-brand underline underline-offset-4">
        None of these work? Suggest times
      </button>
    );
  }
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <input type="hidden" name="token" value={token} />
      <label htmlFor="message" className="block text-sm font-semibold">
        Which days and times suit you?
      </label>
      <textarea
        id="message"
        name="message"
        rows={3}
        required
        maxLength={1000}
        placeholder="For example: any weekday after 3 pm next week"
        className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${button} bg-brand text-brand-foreground`}>
          {pending ? "Sending…" : "Send"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={`${button} text-muted`}>
          Cancel
        </button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
