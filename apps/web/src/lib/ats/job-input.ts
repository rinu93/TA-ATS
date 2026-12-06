// Parses and validates the ATS job form. Pure, so it is unit tested
// (job-input.test.ts); the database checks the same rules again.
import type { EmploymentType, ExperienceLevel, SalaryPeriod, WorkplaceType } from "@/lib/careers/types";

import type { JobStatus } from "./types";

export const EMPLOYMENT_TYPES: Record<EmploymentType, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
  temporary: "Temporary",
};
export const WORKPLACE_TYPES: Record<WorkplaceType, string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
};
export const EXPERIENCE_LEVELS: Record<ExperienceLevel, string> = {
  entry: "Entry",
  mid: "Mid",
  senior: "Senior",
  lead: "Lead",
  executive: "Executive",
};
export const SALARY_PERIODS: Record<SalaryPeriod, string> = {
  year: "per year",
  month: "per month",
  hour: "per hour",
};
export const JOB_STATUSES: JobStatus[] = ["draft", "open", "on_hold", "closed", "archived"];

export interface JobInput {
  title: string;
  slug: string;
  requisition_code: string | null;
  department_id: string | null;
  location_ids: string[];
  employment_type: EmploymentType;
  workplace_type: WorkplaceType;
  experience_level: ExperienceLevel | null;
  summary: string | null;
  description_md: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: SalaryPeriod | null;
  show_salary: boolean;
  headcount: number;
  closes_at: string | null;
  /** Requisition open date (YYYY-MM-DD). Omitted: the database uses today. */
  opened_at?: string;
  expected_tat_days: number | null;
  pipeline_id: string | null;
  application_form_id: string | null;
  hiring_manager_id: string | null;
  recruiter_id: string | null;
  status: JobStatus;
}

export type JobErrors = Partial<Record<keyof JobInput, string>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

type FormLike = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

function text(form: FormLike, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function optional(form: FormLike, name: string): string | null {
  return text(form, name) || null;
}

function pick<T extends string>(value: string, allowed: Record<T, string> | readonly T[]): T | null {
  const keys = Array.isArray(allowed) ? allowed : Object.keys(allowed);
  return (keys as string[]).includes(value) ? (value as T) : null;
}

function id(form: FormLike, name: string, errors: JobErrors, key: keyof JobInput): string | null {
  const v = text(form, name);
  if (!v) return null;
  if (!UUID.test(v)) {
    errors[key] = "Choose an option from the list";
    return null;
  }
  return v;
}

function money(raw: string, errors: JobErrors, key: keyof JobInput): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(/[,\s_]/g, ""));
  if (!Number.isFinite(n) || n < 0) {
    errors[key] = "Enter a positive number";
    return null;
  }
  if (n >= 1e10) {
    errors[key] = "That number is too large";
    return null;
  }
  return Math.round(n * 100) / 100;
}

/**
 * Validate the job form. `now` is injectable so tests are deterministic.
 * Returns either the clean input or field errors (never both).
 */
export function parseJobForm(
  form: FormLike,
  now: Date = new Date(),
): { ok: true; value: JobInput } | { ok: false; errors: JobErrors } {
  const errors: JobErrors = {};

  const title = text(form, "title");
  if (!title) errors.title = "Enter a job title";
  else if (title.length > 200) errors.title = "Keep the title under 200 characters";

  const slug = text(form, "slug") || slugify(title);
  if (title && !SLUG.test(slug)) {
    errors.slug = "Use lowercase letters, numbers and single hyphens";
  }

  const employment_type = pick(text(form, "employment_type"), EMPLOYMENT_TYPES);
  if (!employment_type) errors.employment_type = "Choose an employment type";
  const workplace_type = pick(text(form, "workplace_type"), WORKPLACE_TYPES);
  if (!workplace_type) errors.workplace_type = "Choose a workplace type";
  const levelRaw = text(form, "experience_level");
  const experience_level = levelRaw ? pick(levelRaw, EXPERIENCE_LEVELS) : null;
  if (levelRaw && !experience_level) errors.experience_level = "Choose a level from the list";

  const status = pick(text(form, "status") || "draft", JOB_STATUSES);
  if (!status) errors.status = "Choose a status";

  const location_ids = form
    .getAll("location_ids")
    .filter((v): v is string => typeof v === "string" && UUID.test(v));
  if (status === "open" && location_ids.length === 0) {
    errors.location_ids = "Choose at least one location before opening the job";
  }

  const description_md = text(form, "description_md");
  if (status === "open" && description_md.length < 50) {
    errors.description_md = "Write a description (at least 50 characters) before opening the job";
  }

  const salary_min = money(text(form, "salary_min"), errors, "salary_min");
  const salary_max = money(text(form, "salary_max"), errors, "salary_max");
  if (salary_min !== null && salary_max !== null && salary_max < salary_min) {
    errors.salary_max = "The maximum must be at least the minimum";
  }
  const currencyRaw = text(form, "salary_currency").toUpperCase();
  const salary_currency = currencyRaw || null;
  if (salary_currency && !/^[A-Z]{3}$/.test(salary_currency)) {
    errors.salary_currency = "Use a 3-letter currency code, like INR or USD";
  }
  const periodRaw = text(form, "salary_period");
  const salary_period = periodRaw ? pick(periodRaw, SALARY_PERIODS) : null;
  const show_salary = form.get("show_salary") === "on";
  if (show_salary && (salary_min === null || !salary_currency || !salary_period)) {
    errors.show_salary = "To show pay on the careers site, fill in minimum, currency and period";
  }

  const headcountRaw = text(form, "headcount") || "1";
  const headcount = Number(headcountRaw);
  if (!Number.isInteger(headcount) || headcount < 1 || headcount > 1000) {
    errors.headcount = "Enter a whole number from 1 to 1000";
  }

  let closes_at: string | null = null;
  const closesRaw = text(form, "closes_at");
  if (closesRaw) {
    const d = new Date(`${closesRaw}T23:59:59Z`);
    if (Number.isNaN(d.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(closesRaw)) {
      errors.closes_at = "Enter a valid date";
    } else if (status === "open" && d <= now) {
      errors.closes_at = "The closing date must be in the future for an open job";
    } else {
      closes_at = d.toISOString();
    }
  }

  let opened_at: string | undefined;
  const openedRaw = text(form, "opened_at");
  if (openedRaw) {
    const d = new Date(`${openedRaw}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(openedRaw)) {
      errors.opened_at = "Enter a valid date";
    } else if (d.getTime() > now.getTime() + 366 * 86_400_000) {
      errors.opened_at = "The open date can't be more than a year ahead";
    } else {
      opened_at = openedRaw;
    }
  }

  let expected_tat_days: number | null = null;
  const tatRaw = text(form, "expected_tat_days");
  if (tatRaw) {
    const tat = Number(tatRaw);
    if (!Number.isInteger(tat) || tat < 1 || tat > 365) {
      errors.expected_tat_days = "Enter a whole number of days from 1 to 365";
    } else {
      expected_tat_days = tat;
    }
  }

  const value: JobInput = {
    title,
    slug,
    requisition_code: optional(form, "requisition_code"),
    department_id: id(form, "department_id", errors, "department_id"),
    location_ids,
    employment_type: employment_type ?? "full_time",
    workplace_type: workplace_type ?? "onsite",
    experience_level,
    summary: optional(form, "summary"),
    description_md,
    salary_min,
    salary_max,
    salary_currency,
    salary_period,
    show_salary,
    headcount,
    closes_at,
    ...(opened_at ? { opened_at } : {}),
    expected_tat_days,
    pipeline_id: id(form, "pipeline_id", errors, "pipeline_id"),
    application_form_id: id(form, "application_form_id", errors, "application_form_id"),
    hiring_manager_id: id(form, "hiring_manager_id", errors, "hiring_manager_id"),
    recruiter_id: id(form, "recruiter_id", errors, "recruiter_id"),
    status: status ?? "draft",
  };
  if (value.summary && value.summary.length > 300) errors.summary = "Keep the summary under 300 characters";

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

/** Safe redirect target after sign-in: only paths inside the ATS. */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/ats";
  if (!raw.startsWith("/ats") || raw.startsWith("//") || raw.includes("\\")) return "/ats";
  try {
    const url = new URL(raw, "http://x");
    if (url.origin !== "http://x" || !url.pathname.startsWith("/ats")) return "/ats";
    if (url.pathname === "/ats/login") return "/ats";
    return url.pathname + url.search;
  } catch {
    return "/ats";
  }
}
