"use client";

import { Check, Trash2, X } from "lucide-react";
import { useActionState, useTransition } from "react";

import {
  addSignoff,
  decideSignoff,
  removeSignoff,
  saveKickoff,
  type ActionResult,
} from "@/lib/ats/actions";
import { ROLE_LABELS, type JobStatus, type Signoff, type StaffRole } from "@/lib/ats/types";

import { Badge, buttonClass, Card, cx, inputClass } from "./ui";

type KickoffInitial = {
  meeting_at: string;
  meeting_location: string;
  attendees: string;
  must_haves: string;
  nice_to_haves: string;
  sourcing_plan: string;
  notes: string;
  held: boolean;
  held_label: string | null;
  expected_tat_days: number | null;
};

function Result({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return state.ok ? (
    <p role="status" className="text-sm text-success">{state.message ?? "Saved."}</p>
  ) : (
    <p role="alert" className="text-sm text-danger">{state.error}</p>
  );
}

function Label({ htmlFor, children, hint }: { htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium">
      {children}
      {hint && <span className="ml-1 font-normal text-muted">{hint}</span>}
    </label>
  );
}

export function KickoffForm({ jobId, canEdit, initial }: { jobId: string; canEdit: boolean; initial: KickoffInitial }) {
  const [state, action, pending] = useActionState(saveKickoff, null);
  return (
    <Card
      title="Kick-off meeting"
      actions={initial.held_label && <Badge className="bg-success-soft text-success">Held {initial.held_label}</Badge>}
    >
      <form action={action} className="space-y-4">
        <input type="hidden" name="job_id" value={jobId} />
        <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="meeting_at">When</Label>
            <input id="meeting_at" name="meeting_at" type="datetime-local" defaultValue={initial.meeting_at} className={inputClass} />
          </div>
          <div>
            <Label htmlFor="meeting_location">Where</Label>
            <input id="meeting_location" name="meeting_location" defaultValue={initial.meeting_location} placeholder="Chennai HQ, 4th floor · or a video link" className={inputClass} />
          </div>
          <div>
            <Label htmlFor="attendees">Attendees</Label>
            <input id="attendees" name="attendees" defaultValue={initial.attendees} placeholder="Hiring manager, recruiter, HRBP" className={inputClass} />
          </div>
          <div>
            <Label htmlFor="expected_tat_days" hint="days from req open">Expected TAT</Label>
            <input id="expected_tat_days" name="expected_tat_days" type="number" min={1} max={365} defaultValue={initial.expected_tat_days ?? ""} className={inputClass} />
          </div>
          <div>
            <Label htmlFor="must_haves" hint="one per line">Must-haves</Label>
            <textarea id="must_haves" name="must_haves" rows={5} defaultValue={initial.must_haves} className={inputClass} />
          </div>
          <div>
            <Label htmlFor="nice_to_haves" hint="one per line">Nice-to-haves</Label>
            <textarea id="nice_to_haves" name="nice_to_haves" rows={5} defaultValue={initial.nice_to_haves} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="sourcing_plan">Sourcing plan</Label>
            <textarea id="sourcing_plan" name="sourcing_plan" rows={3} defaultValue={initial.sourcing_plan} placeholder="Channels, target companies, referral push, agencies" className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <textarea id="notes" name="notes" rows={4} defaultValue={initial.notes} className={inputClass} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="held" defaultChecked={initial.held} className="accent-[var(--brand)]" />
            The kick-off meeting has been held
          </label>
        </fieldset>
        {canEdit && (
          <div className="flex items-center justify-end gap-3">
            <Result state={state} />
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Saving…" : "Save kick-off"}
            </button>
          </div>
        )}
      </form>
    </Card>
  );
}

type SignoffView = Signoff & { decided_label: string | null };

const STATUS_STYLE: Record<Signoff["status"], string> = {
  pending: "bg-raised text-muted",
  approved: "bg-success-soft text-success",
  declined: "bg-danger-soft text-danger",
};

export function SignoffPanel({
  jobId,
  jobStatus,
  canEdit,
  me,
  signoffs,
  people,
  hiringManagerId,
}: {
  jobId: string;
  jobStatus: JobStatus;
  canEdit: boolean;
  me: string;
  signoffs: SignoffView[];
  people: { id: string; name: string; role: string }[];
  hiringManagerId: string | null;
}) {
  const [addState, add, adding] = useActionState(addSignoff, null);
  const approved = signoffs.filter((s) => s.status === "approved").length;
  const allApproved = signoffs.length > 0 && approved === signoffs.length;
  return (
    <Card
      title="Hiring sign-off"
      actions={signoffs.length > 0 && <span className="text-xs text-muted tabular-nums">{approved}/{signoffs.length} approved</span>}
    >
      <p className="mb-4 text-sm text-muted">
        {signoffs.length === 0
          ? "Add who must approve this req. While any sign-off is pending, the job can't be opened."
          : allApproved
            ? jobStatus === "open"
              ? "Every sign-off is approved and the job is open."
              : "Every sign-off is approved. You can open the job."
            : "The job can be opened once every sign-off is approved."}
      </p>
      <ul className="space-y-3">
        {signoffs.map((s) => (
          <SignoffItem key={s.id} signoff={s} canDecide={canEdit || s.approver_id === me} canRemove={canEdit} />
        ))}
      </ul>
      {canEdit && (
        <form action={add} className="mt-5 space-y-2 border-t border-line pt-4">
          <input type="hidden" name="job_id" value={jobId} />
          <p className="text-sm font-medium">Add a sign-off</p>
          <input name="label" required maxLength={80} placeholder="e.g. Hiring manager, HRBP, Finance" className={inputClass} aria-label="Sign-off name" />
          <select name="approver_id" defaultValue={signoffs.length === 0 ? (hiringManagerId ?? "") : ""} className={inputClass} aria-label="Approver">
            <option value="">Approver (optional)</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {ROLE_LABELS[p.role as StaffRole] ?? p.role}
              </option>
            ))}
          </select>
          <div className="flex items-center justify-end gap-3">
            <Result state={addState} />
            <button type="submit" disabled={adding} className={buttonClass.secondary}>
              {adding ? "Adding…" : "Add"}
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}

function SignoffItem({ signoff, canDecide, canRemove }: { signoff: SignoffView; canDecide: boolean; canRemove: boolean }) {
  const [state, decide, deciding] = useActionState(decideSignoff, null);
  const [removing, startRemove] = useTransition();
  return (
    <li className="rounded-xl border border-line bg-paper p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{signoff.label}</p>
          <p className="text-xs text-muted">
            {signoff.approver ?? "No approver named"}
            {signoff.decided_label && <> · {signoff.decided_label}</>}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Badge className={STATUS_STYLE[signoff.status]}>
            {signoff.status === "pending" ? "Pending" : signoff.status === "approved" ? "Approved" : "Declined"}
          </Badge>
          {canRemove && (
            <button
              type="button"
              disabled={removing}
              onClick={() => startRemove(async () => void (await removeSignoff(signoff.id)))}
              className={cx(buttonClass.ghost, "p-1")}
              title="Remove"
            >
              <Trash2 aria-hidden className="size-3.5" />
              <span className="sr-only">Remove {signoff.label}</span>
            </button>
          )}
        </div>
      </div>
      {signoff.comment && <p className="mt-2 text-sm text-muted">“{signoff.comment}”</p>}
      {canDecide && signoff.status === "pending" && (
        <form action={decide} className="mt-3 space-y-2">
          <input type="hidden" name="signoff_id" value={signoff.id} />
          <input name="comment" maxLength={2000} placeholder="Comment (optional)" className={inputClass} aria-label="Comment" />
          <div className="flex items-center justify-end gap-2">
            <Result state={state} />
            <button type="submit" name="decision" value="decline" disabled={deciding} className={buttonClass.danger}>
              <X aria-hidden className="size-4" /> Decline
            </button>
            <button type="submit" name="decision" value="approve" disabled={deciding} className={buttonClass.primary}>
              <Check aria-hidden className="size-4" /> Approve
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
