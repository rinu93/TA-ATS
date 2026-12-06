"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";

import {
  addCustomField,
  addRejectionReason,
  addStage,
  deleteStage,
  moveStage,
  saveStage,
  saveStandardFields,
  setActive,
  updateStaff,
  type ActionResult,
} from "@/lib/ats/actions";
import type { FieldMode, StandardFieldName } from "@/lib/careers/types";
import { ROLE_LABELS, type Stage, type StaffMember } from "@/lib/ats/types";

import { buttonClass, cx, inputClass } from "./ui";

function Feedback({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return state.ok ? (
    state.message ? (
      <p role="status" className="text-xs text-success">
        {state.message}
      </p>
    ) : null
  ) : (
    <p role="alert" className="text-xs text-danger">
      {state.error}
    </p>
  );
}

function useResetOnSuccess(state: ActionResult | null) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

// ---------------------------------------------------------------------------
// Pipelines
// ---------------------------------------------------------------------------
export function StageRow({
  stage,
  inUse,
  first,
  last,
}: {
  stage: Stage;
  inUse: number;
  first: boolean;
  last: boolean;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveStage, null);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const fixed = stage.category === "applied" || stage.category === "hired" || stage.category === "rejected";

  function run(fn: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <li className="py-3">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={stage.id} />
        <label className="sr-only" htmlFor={`color-${stage.id}`}>
          Colour
        </label>
        <input
          id={`color-${stage.id}`}
          name="color"
          type="color"
          defaultValue={stage.color ?? "#64748b"}
          className="h-9 w-10 cursor-pointer rounded-md border border-line bg-paper p-1"
        />
        <label className="sr-only" htmlFor={`name-${stage.id}`}>
          Stage name
        </label>
        <input id={`name-${stage.id}`} name="name" defaultValue={stage.name} maxLength={60} className={`${inputClass} w-56! min-w-40 flex-1`} />
        <span className="w-24 text-xs text-muted capitalize">{stage.category}</span>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          SLA
          <input
            name="sla_days"
            type="number"
            min={1}
            max={365}
            defaultValue={stage.sla_days ?? ""}
            placeholder="—"
            className={`${inputClass} w-20! py-1.5`}
            aria-label={`SLA days for ${stage.name}`}
          />
          days
        </label>
        <button type="submit" disabled={pending} className={buttonClass.secondary}>
          Save
        </button>
        <span className="flex items-center">
          <button
            type="button"
            disabled={busy || fixed || first}
            onClick={() => run(() => moveStage(stage.id, "up"))}
            className={buttonClass.ghost}
            aria-label={`Move ${stage.name} up`}
          >
            <ArrowUp aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            disabled={busy || fixed || last}
            onClick={() => run(() => moveStage(stage.id, "down"))}
            className={buttonClass.ghost}
            aria-label={`Move ${stage.name} down`}
          >
            <ArrowDown aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            disabled={busy || stage.category === "applied" || stage.category === "hired" || inUse > 0}
            title={inUse > 0 ? `${inUse} candidate(s) are in this stage` : undefined}
            onClick={() => {
              if (confirm(`Delete the stage “${stage.name}”?`)) run(() => deleteStage(stage.id));
            }}
            className={buttonClass.ghost}
            aria-label={`Delete ${stage.name}`}
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        </span>
      </form>
      <div className="mt-1 flex gap-3">
        {inUse > 0 && <p className="text-xs text-muted">{inUse} in this stage</p>}
        <Feedback state={state} />
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

export function AddStageForm({ pipelineId }: { pipelineId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addStage, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <input type="hidden" name="pipeline_id" value={pipelineId} />
      <label htmlFor={`new-stage-${pipelineId}`} className="sr-only">
        New stage name
      </label>
      <input id={`new-stage-${pipelineId}`} name="name" placeholder="New stage name" maxLength={60} className={`${inputClass} w-56! min-w-40 flex-1`} />
      <label htmlFor={`new-cat-${pipelineId}`} className="sr-only">
        Category
      </label>
      <select id={`new-cat-${pipelineId}`} name="category" defaultValue="interview" className={`${inputClass} w-40!`}>
        <option value="screening">Screening</option>
        <option value="interview">Interview</option>
        <option value="assessment">Assessment</option>
        <option value="offer">Offer</option>
      </select>
      <button type="submit" disabled={pending} className={buttonClass.secondary}>
        Add stage
      </button>
      <Feedback state={state} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Toggles (custom fields, rejection reasons)
// ---------------------------------------------------------------------------
export function ActiveToggle({
  table,
  id,
  active,
  label,
}: {
  table: "rejection_reasons" | "custom_field_definitions";
  id: string;
  active: boolean;
  label: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <input
        type="checkbox"
        defaultChecked={active}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          startTransition(async () => void (await setActive(table, id, next)));
        }}
        className="accent-[var(--brand)]"
        aria-label={`${label} active`}
      />
      Active
    </label>
  );
}

export function AddReasonForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addRejectionReason, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-2">
      <label htmlFor="new-reason" className="sr-only">
        New reason
      </label>
      <input id="new-reason" name="label" placeholder="New rejection reason" maxLength={80} className={`${inputClass} w-64! flex-1`} />
      <label htmlFor="new-reason-by" className="sr-only">
        Who decided
      </label>
      <select id="new-reason-by" name="rejected_by" defaultValue="company" className={`${inputClass} w-48!`}>
        <option value="company">We decided</option>
        <option value="candidate">Candidate decided</option>
      </select>
      <button type="submit" disabled={pending} className={buttonClass.secondary}>
        Add reason
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function AddFieldForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addCustomField, null);
  const ref = useResetOnSuccess(state);
  const [type, setType] = useState("text");
  const isSelect = type === "single_select" || type === "multi_select";
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor="field-label" className="mb-1 block text-sm font-medium">
          Label
        </label>
        <input id="field-label" name="label" maxLength={80} className={inputClass} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="field-entity" className="mb-1 block text-sm font-medium">
            On
          </label>
          <select id="field-entity" name="entity" defaultValue="candidate" className={inputClass}>
            <option value="candidate">Candidate</option>
            <option value="application">Application</option>
            <option value="job">Job</option>
          </select>
        </div>
        <div>
          <label htmlFor="field-type" className="mb-1 block text-sm font-medium">
            Type
          </label>
          <select id="field-type" name="field_type" value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
            <option value="text">Short text</option>
            <option value="long_text">Long text</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
            <option value="boolean">Yes / no</option>
            <option value="single_select">Single choice</option>
            <option value="multi_select">Multiple choice</option>
            <option value="url">URL</option>
            <option value="email">Email</option>
            <option value="phone">Phone</option>
          </select>
        </div>
      </div>
      {isSelect && (
        <div className="sm:col-span-2">
          <label htmlFor="field-options" className="mb-1 block text-sm font-medium">
            Options <span className="font-normal text-muted">(one per line)</span>
          </label>
          <textarea id="field-options" name="options" rows={4} className={inputClass} />
        </div>
      )}
      <div className="sm:col-span-2">
        <label htmlFor="field-help" className="mb-1 block text-sm font-medium">
          Help text <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id="field-help" name="help_text" maxLength={200} className={inputClass} />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass.secondary}>
          Add field
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Application forms
// ---------------------------------------------------------------------------
const STANDARD_LABELS: Record<StandardFieldName, string> = {
  phone: "Phone",
  location: "Location",
  linkedin_url: "LinkedIn",
  portfolio_url: "Portfolio / website",
  resume: "Resume",
  cover_letter: "Cover letter",
};

export function StandardFieldsForm({
  formId,
  config,
  disabled,
}: {
  formId: string;
  config: Record<StandardFieldName, FieldMode>;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveStandardFields, null);
  return (
    <form action={action}>
      <input type="hidden" name="form_id" value={formId} />
      <p className="mb-2 text-xs text-muted">Name and email are always required.</p>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {(Object.keys(STANDARD_LABELS) as StandardFieldName[]).map((field) => (
          <div key={field} className="flex items-center justify-between gap-3">
            <label htmlFor={`${formId}-${field}`} className="text-sm">
              {STANDARD_LABELS[field]}
            </label>
            <select
              id={`${formId}-${field}`}
              name={field}
              defaultValue={config[field]}
              disabled={disabled}
              className={`${inputClass} w-36! py-1.5`}
            >
              <option value="required">Required</option>
              <option value="optional">Optional</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>
        ))}
      </div>
      {!disabled && (
        <div className="mt-3 flex items-center gap-3">
          <button type="submit" disabled={pending} className={buttonClass.secondary}>
            Save fields
          </button>
          <Feedback state={state} />
        </div>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------
export function StaffRow({ member, isSelf }: { member: StaffMember; isSelf: boolean }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateStaff, null);
  return (
    <li className={cx("py-3", !member.is_active && "opacity-60")}>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={member.id} />
        <div className="min-w-48 flex-1">
          <p className="font-medium">
            {member.full_name} {isSelf && <span className="text-xs font-normal text-muted">(you)</span>}
          </p>
          <p className="text-xs text-muted">{member.email}</p>
        </div>
        <label htmlFor={`role-${member.id}`} className="sr-only">
          Role
        </label>
        <select id={`role-${member.id}`} name="role" defaultValue={member.role} className={`${inputClass} w-44! py-1.5`}>
          {Object.entries(ROLE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" name="is_active" defaultChecked={member.is_active} className="accent-[var(--brand)]" />
          Has access
        </label>
        <button type="submit" disabled={pending} className={buttonClass.secondary}>
          Save
        </button>
      </form>
      <div className="mt-1">
        <Feedback state={state} />
      </div>
    </li>
  );
}
