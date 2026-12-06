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

export type StaffRole =
  | "admin"
  | "recruiter"
  | "hiring_manager"
  | "interviewer"
  | "sourcer"
  | "scheduler";
export type InterviewMode = "f2f" | "virtual";
export type OfferStep = "discussion" | "details" | "approvals" | "extended";
export type TatStatus =
  | "no_target"
  | "awaiting_signoff"
  | "on_track"
  | "at_risk"
  | "delayed"
  | "met"
  | "missed";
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
  theme: ThemeId;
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
  interview_mode: InterviewMode | "either" | null;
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
  opened_at: string;
  expected_tat_days: number | null;
  target_close_date: string | null;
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
  interview_mode: InterviewMode | null;
  offer_step: OfferStep | null;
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
  sourcer: "Sourcer",
  scheduler: "Scheduler",
};

export const INTERVIEW_MODE_LABELS: Record<InterviewMode, string> = {
  f2f: "Face to face",
  virtual: "Virtual",
};

export const OFFER_STEPS: OfferStep[] = ["discussion", "details", "approvals", "extended"];
export const OFFER_STEP_LABELS: Record<OfferStep, string> = {
  discussion: "Offer discussion",
  details: "Offer details",
  approvals: "Approvals",
  extended: "Draft & extend",
};

export const TAT_LABELS: Record<TatStatus, string> = {
  no_target: "No TAT set",
  awaiting_signoff: "Awaiting sign-off",
  on_track: "On track",
  at_risk: "At risk",
  delayed: "Delayed",
  met: "Closed on time",
  missed: "Closed late",
};

/** A requisition against its Expected TAT (the requisition_tat view). */
export interface RequisitionTat {
  job_id: string;
  requisition_code: string | null;
  title: string;
  status: JobStatus;
  department: string | null;
  hiring_manager: string | null;
  recruiter: string | null;
  recruiter_id: string | null;
  hiring_manager_id: string | null;
  opened_at: string;
  expected_tat_days: number | null;
  target_close_date: string | null;
  closed_at: string | null;
  days_elapsed: number;
  days_past_target: number | null;
  signoffs_total: number;
  signoffs_approved: number;
  signoffs_declined: number;
  kickoff_held: boolean;
  kickoff_at: string | null;
  active: number;
  hired: number;
  at_applied: number;
  at_screening: number;
  at_interview: number;
  at_offer: number;
  tat_status: TatStatus;
}

export interface Kickoff {
  job_id: string;
  meeting_at: string | null;
  meeting_location: string | null;
  attendees: string | null;
  must_haves: string[];
  nice_to_haves: string[];
  sourcing_plan: string | null;
  notes: string | null;
  held_at: string | null;
}

export interface Signoff {
  id: string;
  job_id: string;
  label: string;
  approver_id: string | null;
  approver: string | null;
  status: "pending" | "approved" | "declined";
  comment: string | null;
  decided_at: string | null;
  decided_by: string | null;
  position: number;
}

export const THEMES = [
  { id: "night-campfire", label: "Campfire", mode: "night", photo: "/photos/t-campfire.webp" },
  { id: "night-forest", label: "Forest", mode: "night", photo: "/photos/t-forest.webp" },
  { id: "night-ride", label: "Night ride", mode: "night", photo: "/photos/t-ride.webp" },
  { id: "night-flight", label: "Night flight", mode: "night", photo: "/photos/t-flight.webp" },
  { id: "night-island", label: "Island dusk", mode: "night", photo: "/photos/ats-bg.webp" },
  { id: "light-mountains", label: "Mountains", mode: "light", photo: "/photos/t-mountains.webp" },
  { id: "light-ocean", label: "Ocean", mode: "light", photo: "/photos/t-ocean.webp" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "night-campfire";
export function isTheme(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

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

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------
export type InterviewStatus = "awaiting_candidate" | "scheduled" | "completed" | "cancelled" | "no_show";

export const INTERVIEW_STATUS_LABELS: Record<InterviewStatus, string> = {
  awaiting_candidate: "Waiting for candidate",
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export type QueueState = "to_schedule" | "with_candidate" | "candidate_asked" | "link_expired";

export const QUEUE_STATE_LABELS: Record<QueueState, string> = {
  to_schedule: "To schedule",
  with_candidate: "With candidate",
  candidate_asked: "Asked for other times",
  link_expired: "Link expired",
};

export interface SchedulingSettings {
  timezone: string;
  work_days: number[];
  /** HH:MM */
  day_start: string;
  /** HH:MM */
  day_end: string;
  slot_step_minutes: number;
  buffer_minutes: number;
  max_per_interviewer_per_day: number;
  min_notice_hours: number;
  self_schedule_hold_hours: number;
}

export interface InterviewRoom {
  id: string;
  location_id: string;
  slug: string;
  name: string;
  floor: string | null;
  seats: number;
  has_screen: boolean;
  is_active: boolean;
  position: number;
}

export interface Office {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  is_headquarters: boolean;
  rooms: InterviewRoom[];
}

export interface PanelMember {
  profile_id: string;
  name: string;
  role: StaffRole | null;
  job_title: string | null;
  is_required: boolean;
  focus: string | null;
}

export interface Interview {
  id: string;
  application_id: string;
  candidate_id: string;
  candidate_name: string;
  candidate_email: string | null;
  job_id: string;
  job_title: string;
  requisition_code: string | null;
  stage_name: string | null;
  status: InterviewStatus;
  mode: InterviewMode;
  duration_minutes: number;
  starts_at: string | null;
  ends_at: string | null;
  location_id: string | null;
  location_name: string | null;
  location_address: string | null;
  room_id: string | null;
  room_name: string | null;
  room_floor: string | null;
  meeting_url: string | null;
  offered_slots: string[];
  self_schedule_token: string | null;
  self_schedule_expires_at: string | null;
  candidate_note: string | null;
  booked_by_candidate: boolean;
  notes: string | null;
  cancel_reason: string | null;
  created_at: string;
  panel: PanelMember[];
}

export interface QueueRow {
  application_id: string;
  candidate_id: string;
  first_name: string;
  last_name: string;
  job_id: string;
  job_title: string;
  requisition_code: string | null;
  stage_name: string;
  interview_mode: InterviewMode | null;
  stage_entered_at: string;
  sla_due_at: string | null;
  interview_id: string | null;
  self_schedule_expires_at: string | null;
  candidate_note: string | null;
  requested_at: string | null;
  queue_state: QueueState;
}

export interface Conflict {
  kind: "panel_clash" | "time_away";
  interview_id: string;
  other_interview_id: string | null;
  profile_id: string;
  person: string;
  starts_at: string;
  reason: string | null;
}

export interface TimeAway {
  id: string;
  profile_id: string;
  person: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
}

export function canSchedule(role: StaffRole): boolean {
  return role === "admin" || role === "recruiter" || role === "scheduler";
}
