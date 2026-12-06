import type {
  CareersJob,
  EmploymentType,
  ExperienceLevel,
  JobLocation,
  SalaryPeriod,
  WorkplaceType,
} from "./types";

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
  temporary: "Temporary",
};

export const WORKPLACE_TYPE_LABELS: Record<WorkplaceType, string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
};

export const EXPERIENCE_LEVEL_LABELS: Record<ExperienceLevel, string> = {
  entry: "Entry level",
  mid: "Mid level",
  senior: "Senior",
  lead: "Lead",
  executive: "Executive",
};

const PERIOD_LABELS: Record<SalaryPeriod, string> = {
  year: "per year",
  month: "per month",
  hour: "per hour",
};

export function formatLocation(loc: JobLocation): string {
  if (loc.is_remote) return loc.country === "Worldwide" ? "Remote" : `Remote, ${loc.country}`;
  return [loc.city ?? loc.name, loc.country].filter(Boolean).join(", ");
}

export function formatLocations(locations: JobLocation[]): string {
  if (locations.length === 0) return "";
  if (locations.length <= 2) return locations.map(formatLocation).join(" · ");
  return `${formatLocation(locations[0])} + ${locations.length - 1} more`;
}

export function formatSalary(job: CareersJob): string | null {
  const { salary_min: min, salary_max: max, salary_currency: currency, salary_period } = job;
  if (min == null || !currency) return null;
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
  const range = max != null && max !== min ? `${fmt.format(min)} – ${fmt.format(max)}` : fmt.format(min);
  return salary_period ? `${range} ${PERIOD_LABELS[salary_period]}` : range;
}

/** Deterministic (timezone-independent) date for server rendering. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}
