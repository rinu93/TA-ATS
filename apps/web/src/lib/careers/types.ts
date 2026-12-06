// Types mirroring the Supabase tables and the public.careers_jobs view.
// The Python package (data/src/ta_data) is the source of truth for the shapes;
// data/tests/test_db_integration.py checks the fixtures match the view exactly.

export type EmploymentType = "full_time" | "part_time" | "contract" | "internship" | "temporary";
export type WorkplaceType = "onsite" | "hybrid" | "remote";
export type ExperienceLevel = "entry" | "mid" | "senior" | "lead" | "executive";
export type SalaryPeriod = "year" | "month" | "hour";
export type FieldType =
  | "text"
  | "long_text"
  | "number"
  | "date"
  | "boolean"
  | "single_select"
  | "multi_select"
  | "url"
  | "email"
  | "phone"
  | "file";

export type SiteSection =
  | "about"
  | "stats"
  | "culture"
  | "perks"
  | "testimonials"
  | "locations"
  | "jobs"
  | "highlights"
  | "process";

export interface Brand {
  mode: "light" | "dark";
  primary: string;
  primary_foreground: string;
  accent: string;
  // Always filled in by ta-data (defaults per mode), validated for contrast.
  background: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  heading_font: "sans" | "serif";
  hero_style: "glow" | "journey";
}

export interface HiringStep {
  title: string;
  description: string;
  duration: string | null;
}

export interface Highlights {
  eyebrow: string | null;
  heading: string;
  intro: string | null;
  items: { title: string; subtitle: string | null; tag: string | null; image_url: string | null }[];
}

export interface SiteConfig {
  sections: SiteSection[];
  hero_cta_label: string;
  jobs_heading: string;
  culture_heading: string;
  process_heading: string;
  locations_heading: string;
  privacy_notice_url: string | null;
  seo_description: string | null;
  equal_opportunity_statement: string | null;
}

export interface CompanyProfile {
  name: string;
  legal_name: string | null;
  tagline: string | null;
  about_md: string;
  mission: string | null;
  website_url: string | null;
  logo_url: string | null;
  hero_image_url: string | null;
  brand: Brand;
  stats: { label: string; value: string }[];
  social_links: { network: string; url: string }[];
  site_config: SiteConfig;
  hiring_process: HiringStep[];
  /** Empty object when not configured. */
  highlights: Highlights | Record<string, never>;
}

export interface CultureValue {
  id: string;
  title: string;
  description: string;
  icon: string | null;
  position: number;
}

export interface Perk {
  id: string;
  title: string;
  description: string;
  category: string | null;
  icon: string | null;
  position: number;
}

export interface Testimonial {
  id: string;
  person_name: string;
  person_role: string;
  quote: string;
  photo_url: string | null;
  location_id: string | null;
  position: number;
}

export interface Department {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  position: number;
}

export interface Location {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  region: string | null;
  country: string;
  country_code: string | null;
  address: string | null;
  timezone: string | null;
  is_remote: boolean;
  is_headquarters: boolean;
  description: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  position: number;
}

export interface FieldOption {
  value: string;
  label: string;
}

export interface FormQuestion {
  key: string;
  label: string;
  field_type: FieldType;
  options: FieldOption[];
  is_required: boolean;
  help_text: string | null;
}

export type FieldMode = "required" | "optional" | "hidden";
export type StandardFieldName =
  | "phone"
  | "location"
  | "linkedin_url"
  | "portfolio_url"
  | "resume"
  | "cover_letter";
export type StandardFields = Record<StandardFieldName, FieldMode>;

// Keep in sync with public.standard_field_mode() and ta_data.models.ats.STANDARD_FIELD_DEFAULTS
export const STANDARD_FIELD_DEFAULTS: StandardFields = {
  phone: "optional",
  location: "optional",
  linkedin_url: "optional",
  portfolio_url: "optional",
  resume: "required",
  cover_letter: "optional",
};

export interface JobLocation {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  region: string | null;
  country: string;
  is_remote: boolean;
}

/** One row of the public.careers_jobs view. */
export interface CareersJob {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description_md: string;
  employment_type: EmploymentType;
  workplace_type: WorkplaceType;
  experience_level: ExperienceLevel | null;
  published_at: string;
  closes_at: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: SalaryPeriod | null;
  department: { id: string; slug: string; name: string } | null;
  locations: JobLocation[];
  standard_fields: Partial<StandardFields>;
  questions: FormQuestion[];
}

export interface CareersFixtures {
  company: CompanyProfile;
  culture_values: CultureValue[];
  perks: Perk[];
  testimonials: Testimonial[];
  departments: Department[];
  locations: Location[];
  jobs: CareersJob[];
}
