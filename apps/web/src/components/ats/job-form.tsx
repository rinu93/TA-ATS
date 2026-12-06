"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";

import { saveJob, type JobFormState } from "@/lib/ats/actions";
import type { JobFormOptions } from "@/lib/ats/data";
import {
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVELS,
  SALARY_PERIODS,
  slugify,
  WORKPLACE_TYPES,
} from "@/lib/ats/job-input";
import { JOB_STATUS_LABELS, ROLE_LABELS, type JobRow, type StaffRole } from "@/lib/ats/types";

import { buttonClass, inputClass } from "./ui";

type Initial = Partial<JobRow> & { applications?: number };

export function JobForm({
  jobId,
  initial,
  options,
}: {
  jobId: string | null;
  initial: Initial;
  options: JobFormOptions;
}) {
  const [state, action, pending] = useActionState<JobFormState, FormData>(saveJob.bind(null, jobId), {
    errors: {},
    error: null,
    saved: false,
  });
  const [title, setTitle] = useState(initial.title ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(jobId));
  const [slug, setSlug] = useState(initial.slug ?? "");
  const e = state.errors;
  const pipelineLocked = (initial.applications ?? 0) > 0;
  const defaultPipeline = options.pipelines.find((p) => p.is_default)?.id;
  const defaultForm = options.forms.find((f) => f.is_default)?.id;

  return (
    <form
      // Submit by hand rather than via the action prop, so React doesn't reset
      // a long form when the server sends back validation errors.
      onSubmit={(ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
    >
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          Saved. The careers site is updated.
        </p>
      )}

      <Section title="Basics">
        <Field label="Job title" name="title" error={e.title} className="sm:col-span-2">
          <input
            id="title"
            name="title"
            value={title}
            onChange={(ev) => {
              setTitle(ev.target.value);
              if (!slugTouched) setSlug(slugify(ev.target.value));
            }}
            required
            className={inputClass}
            aria-invalid={Boolean(e.title)}
          />
        </Field>
        <Field label="URL" name="slug" error={e.slug} hint="careers site address: /jobs/…">
          <input
            id="slug"
            name="slug"
            value={slug}
            onChange={(ev) => {
              setSlugTouched(true);
              setSlug(ev.target.value);
            }}
            className={inputClass}
            aria-invalid={Boolean(e.slug)}
          />
        </Field>
        <Field label="Requisition code" name="requisition_code" error={e.requisition_code} optional>
          <input id="requisition_code" name="requisition_code" defaultValue={initial.requisition_code ?? ""} className={inputClass} />
        </Field>
        <Field label="Department" name="department_id" error={e.department_id} optional>
          <Select name="department_id" defaultValue={initial.department_id ?? ""} empty="No department">
            {options.departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Headcount" name="headcount" error={e.headcount}>
          <input id="headcount" name="headcount" type="number" min={1} max={1000} defaultValue={initial.headcount ?? 1} className={inputClass} />
        </Field>
        <Field label="Employment type" name="employment_type" error={e.employment_type}>
          <Select name="employment_type" defaultValue={initial.employment_type ?? "full_time"}>
            {entries(EMPLOYMENT_TYPES)}
          </Select>
        </Field>
        <Field label="Workplace" name="workplace_type" error={e.workplace_type}>
          <Select name="workplace_type" defaultValue={initial.workplace_type ?? "onsite"}>
            {entries(WORKPLACE_TYPES)}
          </Select>
        </Field>
        <Field label="Experience level" name="experience_level" error={e.experience_level} optional>
          <Select name="experience_level" defaultValue={initial.experience_level ?? ""} empty="Not specified">
            {entries(EXPERIENCE_LEVELS)}
          </Select>
        </Field>
      </Section>

      <Section title="Locations">
        <fieldset className="sm:col-span-2" aria-describedby={e.location_ids ? "location_ids-error" : undefined}>
          <legend className="sr-only">Locations</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.locations.map((l) => (
              <label key={l.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  name="location_ids"
                  value={l.id}
                  defaultChecked={initial.location_ids?.includes(l.id)}
                  className="accent-[var(--brand)]"
                />
                {l.name}
              </label>
            ))}
          </div>
          <ErrorText id="location_ids-error" error={e.location_ids} />
        </fieldset>
      </Section>

      <Section title="Description">
        <Field label="Summary" name="summary" error={e.summary} optional hint="One or two sentences for job listings" className="sm:col-span-2">
          <textarea id="summary" name="summary" rows={2} maxLength={300} defaultValue={initial.summary ?? ""} className={inputClass} />
        </Field>
        <Field label="Description" name="description_md" error={e.description_md} hint="Markdown: ## headings, - lists, **bold**" className="sm:col-span-2">
          <textarea
            id="description_md"
            name="description_md"
            rows={14}
            defaultValue={initial.description_md ?? ""}
            className={`${inputClass} font-mono text-[13px] leading-relaxed`}
            aria-invalid={Boolean(e.description_md)}
          />
        </Field>
      </Section>

      <Section title="Pay">
        <Field label="Minimum" name="salary_min" error={e.salary_min} optional>
          <input id="salary_min" name="salary_min" inputMode="decimal" defaultValue={initial.salary_min ?? ""} className={inputClass} />
        </Field>
        <Field label="Maximum" name="salary_max" error={e.salary_max} optional>
          <input id="salary_max" name="salary_max" inputMode="decimal" defaultValue={initial.salary_max ?? ""} className={inputClass} />
        </Field>
        <Field label="Currency" name="salary_currency" error={e.salary_currency} optional hint="e.g. INR, USD, AED">
          <input id="salary_currency" name="salary_currency" maxLength={3} defaultValue={initial.salary_currency ?? ""} className={`${inputClass} uppercase`} />
        </Field>
        <Field label="Period" name="salary_period" error={e.salary_period} optional>
          <Select name="salary_period" defaultValue={initial.salary_period ?? ""} empty="—">
            {entries(SALARY_PERIODS)}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="show_salary" defaultChecked={initial.show_salary} className="accent-[var(--brand)]" />
            Show pay on the careers site
          </label>
          <ErrorText error={e.show_salary} />
        </div>
      </Section>

      <Section title="Hiring setup">
        <Field
          label="Pipeline"
          name="pipeline_id"
          error={e.pipeline_id}
          hint={pipelineLocked ? "Locked: this job already has candidates" : undefined}
        >
          {pipelineLocked && <input type="hidden" name="pipeline_id" value={initial.pipeline_id ?? ""} />}
          <Select name="pipeline_id" defaultValue={initial.pipeline_id ?? defaultPipeline ?? ""} disabled={pipelineLocked}>
            {options.pipelines.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.is_default ? " (default)" : ""}</option>
            ))}
          </Select>
        </Field>
        <Field label="Application form" name="application_form_id" error={e.application_form_id}>
          <Select name="application_form_id" defaultValue={initial.application_form_id ?? defaultForm ?? ""}>
            {options.forms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}{f.is_default ? " (default)" : ""}</option>
            ))}
          </Select>
        </Field>
        <Field label="Hiring manager" name="hiring_manager_id" error={e.hiring_manager_id} optional>
          <Select name="hiring_manager_id" defaultValue={initial.hiring_manager_id ?? ""} empty="Not assigned">
            {staffOptions(options.staff)}
          </Select>
        </Field>
        <Field label="Recruiter" name="recruiter_id" error={e.recruiter_id} optional>
          <Select name="recruiter_id" defaultValue={initial.recruiter_id ?? ""} empty="Not assigned">
            {staffOptions(options.staff)}
          </Select>
        </Field>
        <Field label="Req open date" name="opened_at" error={e.opened_at} optional hint="Expected TAT is counted from this day. Defaults to today">
          <input id="opened_at" name="opened_at" type="date" defaultValue={initial.opened_at?.slice(0, 10) ?? ""} className={inputClass} />
        </Field>
        <Field label="Expected TAT (days)" name="expected_tat_days" error={e.expected_tat_days} optional hint="Agreed at the kick-off: days from open date to offer accepted">
          <input id="expected_tat_days" name="expected_tat_days" type="number" min={1} max={365} defaultValue={initial.expected_tat_days ?? ""} className={inputClass} />
        </Field>
        <Field label="Closing date" name="closes_at" error={e.closes_at} optional hint="Hidden from the careers site after this day">
          <input id="closes_at" name="closes_at" type="date" defaultValue={initial.closes_at?.slice(0, 10) ?? ""} className={inputClass} />
        </Field>
        <Field label="Status" name="status" error={e.status} hint="Open jobs are live on the careers site">
          <Select name="status" defaultValue={initial.status ?? "draft"}>
            {entries(JOB_STATUS_LABELS)}
          </Select>
        </Field>
      </Section>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : jobId ? "Save changes" : "Create job"}
        </button>
      </div>
    </form>
  );
}

function entries(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>{label}</option>
  ));
}

function staffOptions(staff: JobFormOptions["staff"]) {
  return staff.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name} ({ROLE_LABELS[s.role as StaffRole] ?? s.role})
    </option>
  ));
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-4 text-sm font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({
  label,
  name,
  error,
  hint,
  optional,
  className,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={name} className="mb-1.5 block text-sm font-medium">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <ErrorText id={`${name}-error`} error={error} />
    </div>
  );
}

function ErrorText({ id, error }: { id?: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="mt-1 text-xs text-danger">
      {error}
    </p>
  );
}

function Select({
  name,
  defaultValue,
  empty,
  disabled,
  children,
}: {
  name: string;
  defaultValue: string;
  empty?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <select
      id={name}
      name={disabled ? undefined : name}
      defaultValue={defaultValue}
      disabled={disabled}
      className={inputClass}
    >
      {empty !== undefined && <option value="">{empty}</option>}
      {children}
    </select>
  );
}

