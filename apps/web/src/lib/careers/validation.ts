// Field validation, mirroring public.validate_answer() (SQL) and
// ta_data.validation.answers.validate_value() (Python). All three run the cases
// in shared/validation-cases.json. The database is the final authority; this
// copy gives instant feedback and avoids uploading a resume for an invalid form.

import type { FieldOption, FieldType } from "./types";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const URL_RE = /^https?:\/\/\S+$/i;
const PHONE_RE = /^\+?[0-9 ()\-.]{6,25}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const TEXT_MAX = 500;
export const LONG_TEXT_MAX = 10_000;

function isBlank(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

function isValidDate(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Returns an error message, or null when the value is acceptable. */
export function validateValue(
  fieldType: FieldType,
  value: unknown,
  { required = false, options = [] }: { required?: boolean; options?: FieldOption[] } = {},
): string | null {
  if (isBlank(value)) return required ? "This field is required." : null;

  const allowed = new Set(options.map((o) => o.value));

  switch (fieldType) {
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? null : "Must be a number.";
    case "boolean":
      return typeof value === "boolean" ? null : "Must be yes or no.";
    case "multi_select":
      if (!Array.isArray(value)) return "Must be a list of options.";
      return value.every((v) => typeof v === "string" && allowed.has(v))
        ? null
        : "Contains an option that is not allowed.";
  }

  if (typeof value !== "string") return "Must be text.";

  switch (fieldType) {
    case "single_select":
      return allowed.has(value) ? null : "Not an allowed option.";
    case "date":
      if (!DATE_RE.test(value)) return "Must be a date (YYYY-MM-DD).";
      return isValidDate(value) ? null : "Must be a valid date.";
    case "email":
      return EMAIL_RE.test(value) ? null : "Must be a valid email address.";
    case "url":
      return URL_RE.test(value) ? null : "Must be a link starting with http:// or https://.";
    case "phone":
      return PHONE_RE.test(value) ? null : "Must be a valid phone number.";
    case "long_text":
      return value.length <= LONG_TEXT_MAX ? null : "Must be 10,000 characters or fewer.";
    default:
      return value.length <= TEXT_MAX ? null : "Must be 500 characters or fewer.";
  }
}
