"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";

import { addNote, deleteNote, moveApplication, reopenApplication, type ActionResult } from "@/lib/ats/actions";
import type { ApplicationStatus, RejectionReason, Stage } from "@/lib/ats/types";

import { RejectDialog } from "./board";
import { buttonClass, inputClass } from "./ui";

export function ApplicationActions({
  applicationId,
  candidateName,
  status,
  stageId,
  stages,
  reasons,
}: {
  applicationId: string;
  candidateName: string;
  status: ApplicationStatus;
  stageId: string | null;
  stages: Stage[];
  reasons: RejectionReason[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const closed = status === "rejected" || status === "withdrawn";

  function run(fn: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {closed ? (
        <button type="button" disabled={pending} onClick={() => run(() => reopenApplication(applicationId))} className={buttonClass.secondary}>
          Reopen
        </button>
      ) : (
        <>
          <label htmlFor={`stage-${applicationId}`} className="sr-only">
            Stage
          </label>
          <select
            id={`stage-${applicationId}`}
            key={stageId}
            defaultValue={stageId ?? ""}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.value;
              run(() => moveApplication(applicationId, next));
            }}
            className={`${inputClass} w-auto! py-1.5`}
          >
            {stages
              .filter((s) => s.category !== "rejected")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <button type="button" onClick={() => setRejecting(true)} className={buttonClass.danger}>
            Reject
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
      {rejecting && (
        <RejectDialog
          card={{ application_id: applicationId, name: candidateName }}
          reasons={reasons}
          onClose={() => setRejecting(false)}
        />
      )}
    </div>
  );
}

export function NoteForm({ applicationId }: { applicationId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addNote, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="application_id" value={applicationId} />
      <label htmlFor={`note-${applicationId}`} className="sr-only">
        Add a note
      </label>
      <textarea
        id={`note-${applicationId}`}
        name="body"
        rows={3}
        maxLength={10000}
        placeholder="Add a note for the hiring team…"
        className={inputClass}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted">Visible to everyone on the hiring team. Never shown to the candidate.</p>
        <button type="submit" disabled={pending} className={`${buttonClass.secondary} shrink-0`}>
          {pending ? "Adding…" : "Add note"}
        </button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function DeleteNoteButton({ noteId }: { noteId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this note?")) startTransition(async () => void (await deleteNote(noteId)));
      }}
      className="text-xs text-muted hover:text-danger"
    >
      Delete
    </button>
  );
}
