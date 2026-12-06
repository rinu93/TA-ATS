// Types for ATS screens. Shapes follow the tables in supabase/migrations.
import type {
  EmploymentType,
  ExperienceLevel,
  FieldMode,
  FieldOption,
  FieldType,
  SalaryPeriod,
  StandardFieldName,
  WorkplaceType,
} from "@/lib/careers/types";

export type StaffRole = "admin" | "recruiter" | "hiring_manager" | "interviewer";
export type JobStatus = "draft" | "open" | "on_hold" | "closed" | "archived";
export type StageCategory =
  | "applied"
  | "screening"
  | "interview"
  | "assessment"
  | "offer"
  | "hired"
  | "rejected";
export type ApplicationStatus = "active" | "rejected" | "withdrawn" | "hired";
export type FieldEntity = "candidate" | "application" | "job";

export interface Staff {
  id: string;
  email: string;
  full_name: string;
  job_title: string | null;
  role: StaffRole;
}

export interface StaffMember extends Staff {
  is_active: boolean;
}

export interface Stage {
  id: string;
  pipeline_id: string;
  slug: string;
  name: string;
  category: StageCategory;
  position: number;
  color: string | null;
  sla_days: number | null;
}

export interface Pipeline {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_default: boolean;
  stages: Stage[];
}

export interface RejectionReason {
  id: string;
  slug: string;
  label: string;
  rejected_by: "company" | "candidate";
  is_active: boolean;
  position: number;
}

export interface CustomField {
  id: string;
  entity: FieldEntity;
  key: string;
  label: string;
  field_type: FieldType;
  options: FieldOption[];
  is_required: boolean;
  is_active: boolean;
  help_text: string | null;
  position: number;
}

export interface FormQuestionRow {
  id: string;
  key: string;
  label: string;
  field_type: FieldType;
  is_required: boolean;
  position: number;
}

export interface ApplicationForm {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_default: boolean;
  standard_fields: Partial<Record<StandardFieldName, FieldMode>>;
  questions: FormQuestionRow[];
}

export interface Option {
  id: string;
  name: string;
}

export interface JobRow {
  id: string;
  slug: string;
  requisition_code: string | null;
  title: string;
  department_id: string | null;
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
  status: JobStatus;
  headcount: number;
  published_at: string | null;
  closes_at: string | null;
  pipeline_id: string | null;
  application_form_id: string | null;
  hiring_manager_id: string | null;
  recruiter_id: string | null;
  updated_at: string;
  location_ids: string[];
}

export interface JobSummary {
  id: string;
  slug: string;
  title: string;
  status: JobStatus;
  department: string | null;
  locations: string[];
  published_at: string | null;
  closes_at: string | null;
  updated_at: string;
  active: number;
  total: number;
  new_this_week: number;
}

export interface BoardCard {
  application_id: string;
  candidate_id: string;
  name: string;
  email: string;
  location: string | null;
  source: string | null;
  status: ApplicationStatus;
  stage_id: string;
  applied_at: string;
  stage_entered_at: string;
  rejection_reason: string | null;
  notes: number;
}

export interface CandidateListRow {
  id: string;
  name: string;
  email: string;
  location: string | null;
  created_at: string;
  applications: {
    id: string;
    job_title: string;
    stage: string;
    stage_color: string | null;
    status: ApplicationStatus;
  }[];
}

export interface HistoryEvent {
  id: string;
  created_at: string;
  from_stage: string | null;
  to_stage: string | null;
  status: ApplicationStatus | null;
  rejection_reason: string | null;
  moved_by: string | null;
  note: string | null;
}

export interface Note {
  id: string;
  body: string;
  created_at: string;
  author_id: string | null;
  author: string | null;
}

export interface ApplicationDetail {
  id: string;
  status: ApplicationStatus;
  source: string | null;
  applied_at: string;
  stage_entered_at: string;
  cover_letter: string | null;
  answers: Record<string, unknown>;
  custom_fields: Record<string, unknown>;
  rejection_reason: string | null;
  job: { id: string; title: string; slug: string; pipeline_id: string | null };
  stage: Stage | null;
  question_labels: Record<string, string>;
  history: HistoryEvent[];
  notes: Note[];
}

export interface CandidateDetail {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  location_text: string | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  resume_path: string | null;
  source: string | null;
  tags: string[];
  custom_fields: Record<string, unknown>;
  consent_given_at: string | null;
  created_at: string;
  applications: ApplicationDetail[];
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Admin",
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  interviewer: "Interviewer",
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  draft: "Draft",
  open: "Open",
  on_hold: "On hold",
  closed: "Closed",
  archived: "Archived",
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  active: "Active",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  hired: "Hired",
};

/** Admins and recruiters change hiring data; everyone else reads and adds notes. */
export function canEditHiring(role: StaffRole): boolean {
  return role === "admin" || role === "recruiter";
}
