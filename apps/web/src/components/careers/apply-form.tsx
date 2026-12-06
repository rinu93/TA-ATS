"use client";

import { CircleAlert, CircleCheck, FileText } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";

import { submitApplication, type ApplyState } from "@/lib/careers/apply";
import { RESUME_ACCEPT } from "@/lib/careers/apply-config";
import {
  STANDARD_FIELD_DEFAULTS,
  type CareersJob,
  type FieldMode,
  type FormQuestion,
} from "@/lib/careers/types";

const inputClass =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-base shadow-xs transition " +
  "placeholder:text-muted/60 focus:border-brand focus:outline-none focus:ring-4 ring-brand-soft " +
  "aria-[invalid=true]:border-danger sm:text-sm";

function Field({
  id,
  label,
  required,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  required: boolean;
  help?: string | null;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required ? (
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        ) : (
          <span className="font-normal text-muted"> (optional)</span>
        )}
      </label>
      {help ? (
        <p id={`${id}-help`} className="-mt-0.5 text-xs text-muted">
          {help}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, help?: string | null, error?: string) {
  return [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
}

function QuestionInput({
  q,
  error,
  value,
}: {
  q: FormQuestion;
  error?: string;
  value?: string | string[];
}) {
  const id = `q_${q.key}`;
  const common = {
    id,
    name: id,
    required: q.is_required,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy(id, q.help_text, error),
  } as const;
  const first = Array.isArray(value) ? value[0] : value;

  switch (q.field_type) {
    case "long_text":
      return <textarea {...common} rows={5} maxLength={10000} defaultValue={first} className={inputClass} />;
    case "number":
      return <input {...common} type="number" step="any" inputMode="decimal" defaultValue={first} className={inputClass} />;
    case "date":
      return <input {...common} type="date" defaultValue={first} className={inputClass} />;
    case "url":
      return <input {...common} type="url" placeholder="https://" defaultValue={first} className={inputClass} />;
    case "email":
      return <input {...common} type="email" defaultValue={first} className={inputClass} />;
    case "phone":
      return <input {...common} type="tel" defaultValue={first} className={inputClass} />;
    case "single_select":
      return (
        // key: React's post-action form reset restores a <select> to its *initial*
        // default, so remount it when the restored value changes.
        <select key={first ?? ""} {...common} defaultValue={first ?? ""} className={inputClass}>
          <option value="" disabled={q.is_required}>
            Select…
          </option>
          {q.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "boolean":
      return (
        <div role="radiogroup" aria-label={q.label} className="flex gap-6 pt-1" aria-describedby={common["aria-describedby"]}>
          {[
            ["true", "Yes"],
            ["false", "No"],
          ].map(([v, label]) => (
            <label key={v} className="inline-flex items-center gap-2 text-sm">
              <input type="radio" name={id} value={v} defaultChecked={first === v} required={q.is_required} className="size-4 accent-[var(--brand)]" />
              {label}
            </label>
          ))}
        </div>
      );
    case "multi_select": {
      const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
      return (
        <fieldset aria-describedby={common["aria-describedby"]} className="grid gap-2 pt-1 sm:grid-cols-2">
          <legend className="sr-only">{q.label}</legend>
          {q.options.map((o) => (
            <label key={o.value} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name={id} value={o.value} defaultChecked={selected.has(o.value)} className="size-4 rounded accent-[var(--brand)]" />
              {o.label}
            </label>
          ))}
        </fieldset>
      );
    }
    default:
      return <input {...common} type="text" maxLength={500} defaultValue={first} className={inputClass} />;
  }
}

export function ApplyForm({
  job,
  companyName,
  privacyUrl,
}: {
  job: CareersJob;
  companyName: string;
  privacyUrl: string | null;
}) {
  const [state, action, pending] = useActionState<ApplyState, FormData>(
    submitApplication.bind(null, job.slug),
    { status: "idle" },
  );
  const alertRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  if (state.status === "success") {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        role="status"
        className="glass-card rounded-2xl p-8 text-center"
      >
        <CircleCheck aria-hidden className="mx-auto size-10 text-brand" />
        <h2 className="font-heading mt-4 text-2xl font-semibold">Application sent!</h2>
        <p className="mt-2 text-muted">
          Thanks for applying for <strong className="text-ink">{job.title}</strong>. Our team will review
          your application and get back to you by email.
        </p>
        {state.demo ? (
          <p className="mt-4 text-xs text-muted">
            Demo mode: no database is connected, so this application was validated but not stored.
          </p>
        ) : null}
        <Link href="/jobs" className="mt-6 inline-block font-semibold text-brand-strong">
          Browse other roles
        </Link>
      </div>
    );
  }

  const modes = { ...STANDARD_FIELD_DEFAULTS, ...job.standard_fields };
  const err = state.fieldErrors ?? {};
  const val = (name: string) => {
    const v = state.values?.[name];
    return Array.isArray(v) ? v[0] : v;
  };
  const shown = (m: FieldMode) => m !== "hidden";

  const textField = (
    name: "first_name" | "last_name" | "email" | "phone" | "location" | "linkedin_url" | "portfolio_url",
    label: string,
    mode: FieldMode,
    type: string,
    extra: Record<string, string> = {},
  ) =>
    shown(mode) ? (
      <Field id={name} label={label} required={mode === "required"} error={err[name]}>
        <input
          id={name}
          name={name}
          type={type}
          required={mode === "required"}
          defaultValue={val(name)}
          aria-invalid={err[name] ? true : undefined}
          aria-describedby={describedBy(name, null, err[name])}
          className={inputClass}
          {...extra}
        />
      </Field>
    ) : null;

  return (
    <form action={action} noValidate className="glass-card space-y-8 rounded-3xl p-5 sm:p-8">
      {state.status === "error" ? (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="flex gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger"
        >
          <CircleAlert aria-hidden className="size-5 shrink-0" />
          <div>
            <p className="font-semibold">{state.message}</p>
            {modes.resume !== "hidden" && state.fieldErrors ? (
              <p className="mt-1">For your security, please re-attach your resume before resubmitting.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Honeypot for bots: hidden from people and assistive tech. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Company website
          <input type="text" name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="min-w-0 space-y-5">
        <legend className="font-heading text-xl font-semibold">About you</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          {textField("first_name", "First name", "required", "text", { autoComplete: "given-name" })}
          {textField("last_name", "Last name", "required", "text", { autoComplete: "family-name" })}
          {textField("email", "Email", "required", "email", { autoComplete: "email" })}
          {textField("phone", "Phone", modes.phone, "tel", { autoComplete: "tel" })}
        </div>
        {textField("location", "Where are you based?", modes.location, "text", {
          autoComplete: "address-level2",
          placeholder: "City, country",
        })}
        <div className="grid gap-5 sm:grid-cols-2">
          {textField("linkedin_url", "LinkedIn profile", modes.linkedin_url, "url", { placeholder: "https://" })}
          {textField("portfolio_url", "Portfolio or website", modes.portfolio_url, "url", { placeholder: "https://" })}
        </div>
      </fieldset>

      {shown(modes.resume) || shown(modes.cover_letter) ? (
        <fieldset className="min-w-0 space-y-5">
          <legend className="font-heading text-xl font-semibold">Your experience</legend>
          {shown(modes.resume) ? (
            <Field
              id="resume"
              label="Resume / CV"
              required={modes.resume === "required"}
              help="PDF or Word, up to 10 MB."
              error={err.resume}
            >
              <label
                htmlFor="resume"
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-surface px-4 py-4 text-sm text-muted hover:border-brand/50"
              >
                <FileText aria-hidden className="size-5 text-brand" />
                <input
                  id="resume"
                  name="resume"
                  type="file"
                  accept={RESUME_ACCEPT}
                  required={modes.resume === "required"}
                  aria-invalid={err.resume ? true : undefined}
                  aria-describedby={describedBy("resume", "x", err.resume)}
                  className="text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-1.5 file:font-semibold file:text-brand-foreground"
                />
              </label>
            </Field>
          ) : null}
          {shown(modes.cover_letter) ? (
            <Field
              id="cover_letter"
              label="Cover letter"
              required={modes.cover_letter === "required"}
              error={err.cover_letter}
            >
              <textarea
                id="cover_letter"
                name="cover_letter"
                rows={6}
                maxLength={10000}
                required={modes.cover_letter === "required"}
                defaultValue={val("cover_letter")}
                aria-invalid={err.cover_letter ? true : undefined}
                aria-describedby={describedBy("cover_letter", null, err.cover_letter)}
                className={inputClass}
              />
            </Field>
          ) : null}
        </fieldset>
      ) : null}

      {job.questions.length ? (
        <fieldset className="min-w-0 space-y-5">
          <legend className="font-heading text-xl font-semibold">A few questions</legend>
          {job.questions.map((q) => (
            <Field
              key={q.key}
              id={`q_${q.key}`}
              label={q.label}
              required={q.is_required}
              help={q.help_text}
              error={err[`q_${q.key}`]}
            >
              <QuestionInput q={q} error={err[`q_${q.key}`]} value={state.values?.[`q_${q.key}`]} />
            </Field>
          ))}
        </fieldset>
      ) : null}

      <div className="space-y-2">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            required
            aria-invalid={err.consent ? true : undefined}
            aria-describedby={err.consent ? "consent-error" : undefined}
            className="mt-0.5 size-4 rounded accent-[var(--brand)]"
          />
          <span>
            I agree that {companyName} may store and process my data to assess my application
            {privacyUrl ? (
              <>
                {" "}
                as described in the{" "}
                <Link href={privacyUrl} className="font-medium text-brand-strong underline" target="_blank">
                  candidate privacy notice
                </Link>
              </>
            ) : null}
            .
          </span>
        </label>
        {err.consent ? (
          <p id="consent-error" className="text-sm text-danger">
            {err.consent}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-brand px-6 py-3.5 font-semibold text-brand-foreground shadow-sm transition hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {pending ? "Sending application…" : "Submit application"}
      </button>
    </form>
  );
}
