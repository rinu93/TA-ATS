"use server";

import { MAX_RESUME_BYTES } from "./apply-config";
import { getJob } from "./data";
import { getPublicSupabase } from "@/lib/supabase/public-client";
import {
  STANDARD_FIELD_DEFAULTS,
  type CareersJob,
  type FieldType,
  type StandardFieldName,
  type StandardFields,
} from "./types";
import { validateValue } from "./validation";

export interface ApplyState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted text values, so the form can be re-filled after an error. */
  values?: Record<string, string | string[]>;
  demo?: boolean;
}

const RESUME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const RESUME_EXT = /\.(pdf|doc|docx)$/i;

const STANDARD_FIELD_TYPES: Record<Exclude<StandardFieldName, "resume">, FieldType> = {
  phone: "phone",
  location: "text",
  linkedin_url: "url",
  portfolio_url: "url",
  cover_letter: "long_text",
};

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function standardFields(job: CareersJob): StandardFields {
  return { ...STANDARD_FIELD_DEFAULTS, ...job.standard_fields };
}

function readAnswers(job: CareersJob, form: FormData): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  for (const q of job.questions) {
    const name = `q_${q.key}`;
    if (q.field_type === "multi_select") {
      const values = form.getAll(name).filter((v): v is string => typeof v === "string");
      if (values.length) answers[q.key] = values;
      continue;
    }
    const raw = text(form, name);
    if (raw === "") continue;
    if (q.field_type === "number") {
      answers[q.key] = Number.isFinite(Number(raw)) ? Number(raw) : raw;
    } else if (q.field_type === "boolean") {
      answers[q.key] = raw === "true" ? true : raw === "false" ? false : raw;
    } else {
      answers[q.key] = raw;
    }
  }
  return answers;
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+/, "");
  return (cleaned || "resume").slice(-120);
}

function keepValues(form: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$") || key === "resume") continue;
    const all = form.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = all.length > 1 || key.startsWith("q_") ? all : (all[0] ?? "");
  }
  return out;
}

export async function submitApplication(
  jobSlug: string,
  _prev: ApplyState,
  form: FormData,
): Promise<ApplyState> {
  const values = keepValues(form);

  // Honeypot: real people never see or fill this field.
  if (text(form, "company_website") !== "") {
    return { status: "success" };
  }

  const job = await getJob(jobSlug);
  if (!job) {
    return { status: "error", message: "This job is no longer open for applications.", values };
  }

  const modes = standardFields(job);
  const errors: Record<string, string> = {};
  const candidate = {
    first_name: text(form, "first_name"),
    last_name: text(form, "last_name"),
    email: text(form, "email"),
    phone: text(form, "phone"),
    location: text(form, "location"),
    linkedin_url: text(form, "linkedin_url"),
    portfolio_url: text(form, "portfolio_url"),
  };
  const coverLetter = text(form, "cover_letter");

  if (!candidate.first_name) errors.first_name = "First name is required.";
  if (!candidate.last_name) errors.last_name = "Last name is required.";
  const emailError = validateValue("email", candidate.email, { required: true });
  if (emailError) errors.email = emailError === "This field is required." ? "Email is required." : emailError;
  if (form.get("consent") !== "on") errors.consent = "Please accept the privacy notice to apply.";

  for (const [name, type] of Object.entries(STANDARD_FIELD_TYPES) as [
    Exclude<StandardFieldName, "resume">,
    FieldType,
  ][]) {
    if (modes[name] === "hidden") continue;
    const value = name === "cover_letter" ? coverLetter : candidate[name];
    const err = validateValue(type, value, { required: modes[name] === "required" });
    if (err) errors[name] = err;
  }

  const resume = form.get("resume");
  const hasResume = resume instanceof File && resume.size > 0;
  if (modes.resume !== "hidden") {
    if (!hasResume) {
      if (modes.resume === "required") errors.resume = "Please attach your resume.";
    } else if (resume.size > MAX_RESUME_BYTES) {
      errors.resume = "Resume must be 10 MB or smaller.";
    } else if (!RESUME_EXT.test(resume.name) || (resume.type && !RESUME_TYPES.has(resume.type))) {
      errors.resume = "Resume must be a PDF or Word document.";
    }
  }

  const answers = readAnswers(job, form);
  for (const q of job.questions) {
    const err = validateValue(q.field_type, answers[q.key], {
      required: q.is_required,
      options: q.options,
    });
    if (err) errors[`q_${q.key}`] = err;
  }

  if (Object.keys(errors).length > 0) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: errors,
      values,
    };
  }

  const supabase = getPublicSupabase();
  if (!supabase) {
    // Demo mode: no database configured. Everything above was validated for real.
    return { status: "success", demo: true };
  }

  let resumePath: string | null = null;
  if (hasResume && modes.resume !== "hidden") {
    resumePath = `applications/${crypto.randomUUID()}/${sanitizeFilename(resume.name)}`;
    const { error } = await supabase.storage.from("resumes").upload(resumePath, resume, {
      contentType: resume.type || undefined,
      upsert: false,
    });
    if (error) {
      console.error("resume upload failed", error);
      return {
        status: "error",
        message: "We couldn't upload your resume. Please try again.",
        values,
      };
    }
  }

  const { error } = await supabase.rpc("submit_application", {
    p_job_slug: job.slug,
    p_candidate: candidate,
    p_answers: answers,
    p_cover_letter: coverLetter || null,
    p_resume_path: resumePath,
    p_source: text(form, "source") || "careers_site",
    p_consent: true,
  });

  if (error) {
    switch (error.code) {
      case "22023": {
        const fieldErrors: Record<string, string> = {};
        try {
          for (const e of JSON.parse(error.details ?? "[]") as { field: string; message: string }[]) {
            const isQuestion = job.questions.some((q) => q.key === e.field);
            fieldErrors[isQuestion ? `q_${e.field}` : e.field] = e.message;
          }
        } catch {
          /* fall through to generic message */
        }
        return { status: "error", message: "Please fix the highlighted fields.", fieldErrors, values };
      }
      case "23505":
        return {
          status: "error",
          message: "You've already applied for this role with this email address. We'll be in touch!",
          values,
        };
      case "P0002":
        return { status: "error", message: "This job is no longer open for applications.", values };
      default:
        console.error("submit_application failed", error);
        return {
          status: "error",
          message: "Something went wrong on our side. Please try again in a moment.",
          values,
        };
    }
  }

  return { status: "success" };
}
