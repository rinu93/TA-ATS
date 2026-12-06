import "server-only";

import { db, getStaff } from "./auth";
import type {
  ApplicationDetail,
  ApplicationForm,
  BoardCard,
  CandidateDetail,
  CandidateListRow,
  CustomField,
  JobRow,
  JobStatus,
  JobSummary,
  Kickoff,
  Option,
  Pipeline,
  RejectionReason,
  RequisitionTat,
  Signoff,
  Stage,
  StaffMember,
} from "./types";

/**
 * ATS reads. They run at request time as the signed-in user (RLS applies),
 * so nothing here is cached across users; every page renders them inside
 * <Suspense>. Each function calls getStaff() first, so it can't run signed out.
 */

type Row = Record<string, unknown>;
const WEEK_MS = 7 * 24 * 3600 * 1000;

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Failed to load ${what}: ${result.error.message}`);
  return result.data as T;
}

/** PostgREST returns an embedded row as an object or a one-item array. */
function one(value: unknown): Row | null {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? null;
  return (value as Row | null | undefined) ?? null;
}

const STAGE_COLUMNS = "id, pipeline_id, slug, name, category, position, color, sla_days, interview_mode";

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
export interface Dashboard {
  openJobs: number;
  active: number;
  newThisWeek: number;
  inOffer: number;
  hiredThisMonth: number;
  overdue: {
    application_id: string;
    candidate_id: string;
    name: string;
    job: string;
    job_id: string;
    stage: string;
    days: number;
    sla: number;
  }[];
  recent: {
    id: string;
    created_at: string;
    candidate_id: string;
    name: string;
    job: string;
    to_stage: string | null;
    status: string | null;
    moved_by: string | null;
    is_new: boolean;
  }[];
}

export async function getDashboard(): Promise<Dashboard> {
  await getStaff();
  const supabase = await db();
  const now = Date.now();

  const [jobs, apps, events] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase
      .from("applications")
      .select(
        `id, status, applied_at, stage_entered_at, candidate_id,
         candidate:candidates(first_name, last_name),
         job:jobs(id, title),
         stage:pipeline_stages(name, category, sla_days)`,
      )
      .in("status", ["active", "hired"])
      .limit(5000),
    supabase
      .from("application_stage_events")
      .select(
        `id, created_at, status, from_stage_id,
         to_stage:pipeline_stages!to_stage_id(name),
         mover:profiles!moved_by(full_name),
         application:applications(candidate_id, candidate:candidates(first_name, last_name), job:jobs(title))`,
      )
      .order("created_at", { ascending: false })
      .limit(12),
  ]);
  if (jobs.error) throw new Error(jobs.error.message);
  const appRows = check(apps, "applications") as Row[];
  const eventRows = check(events, "activity") as Row[];

  const monthAgo = now - 30 * 24 * 3600 * 1000;
  let active = 0;
  let newThisWeek = 0;
  let inOffer = 0;
  let hiredThisMonth = 0;
  const overdue: Dashboard["overdue"] = [];
  for (const a of appRows) {
    const stage = one(a.stage as Row | null);
    const cand = one(a.candidate as Row | null);
    const job = one(a.job as Row | null);
    if (a.status === "hired") {
      if (Date.parse(a.stage_entered_at as string) >= monthAgo) hiredThisMonth++;
      continue;
    }
    active++;
    if (now - Date.parse(a.applied_at as string) < WEEK_MS) newThisWeek++;
    if (stage?.category === "offer") inOffer++;
    const sla = stage?.sla_days as number | null;
    const days = Math.floor((now - Date.parse(a.stage_entered_at as string)) / (24 * 3600 * 1000));
    if (sla && days > sla) {
      overdue.push({
        application_id: a.id as string,
        candidate_id: a.candidate_id as string,
        name: `${cand?.first_name} ${cand?.last_name}`,
        job: (job?.title as string) ?? "",
        job_id: (job?.id as string) ?? "",
        stage: (stage?.name as string) ?? "",
        days,
        sla,
      });
    }
  }
  overdue.sort((x, y) => y.days - y.sla - (x.days - x.sla));

  return {
    openJobs: jobs.count ?? 0,
    active,
    newThisWeek,
    inOffer,
    hiredThisMonth,
    overdue: overdue.slice(0, 8),
    recent: eventRows.map((e) => {
      const app = one(e.application as Row | null);
      const cand = one(app?.candidate as Row | null);
      return {
        id: e.id as string,
        created_at: e.created_at as string,
        candidate_id: (app?.candidate_id as string) ?? "",
        name: cand ? `${cand.first_name} ${cand.last_name}` : "Unknown",
        job: (one(app?.job as Row | null)?.title as string) ?? "",
        to_stage: (one(e.to_stage as Row | null)?.name as string) ?? null,
        status: (e.status as string) ?? null,
        moved_by: (one(e.mover as Row | null)?.full_name as string) ?? null,
        is_new: e.from_stage_id === null && e.status === "active",
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------
export async function listJobs(): Promise<JobSummary[]> {
  await getStaff();
  const supabase = await db();
  const rows = check(
    await supabase
      .from("jobs")
      .select(
        `id, slug, title, status, published_at, closes_at, updated_at,
         department:departments(name),
         job_locations(location:locations(name, position)),
         applications(status, applied_at)`,
      )
      .order("updated_at", { ascending: false }),
    "jobs",
  ) as Row[];
  const now = Date.now();
  return rows.map((j) => {
    const apps = (j.applications as Row[]) ?? [];
    return {
      id: j.id as string,
      slug: j.slug as string,
      title: j.title as string,
      status: j.status as JobStatus,
      department: (one(j.department as Row | null)?.name as string) ?? null,
      locations: ((j.job_locations as Row[]) ?? [])
        .map((l) => one(l.location as Row | null))
        .filter((l): l is Row => l !== null)
        .sort((a, b) => (a.position as number) - (b.position as number))
        .map((l) => l.name as string),
      published_at: j.published_at as string | null,
      closes_at: j.closes_at as string | null,
      updated_at: j.updated_at as string,
      total: apps.length,
      active: apps.filter((a) => a.status === "active").length,
      new_this_week: apps.filter((a) => now - Date.parse(a.applied_at as string) < WEEK_MS).length,
    };
  });
}

export async function getJobForEdit(id: string): Promise<(JobRow & { applications: number }) | null> {
  await getStaff();
  const supabase = await db();
  const row = check(
    await supabase
      .from("jobs")
      .select("*, job_locations(location_id), applications(count)")
      .eq("id", id)
      .maybeSingle(),
    "job",
  ) as Row | null;
  if (!row) return null;
  const { job_locations, applications, ...job } = row;
  return {
    ...(job as unknown as JobRow),
    location_ids: ((job_locations as Row[]) ?? []).map((l) => l.location_id as string),
    applications: (one(applications as Row[] | null)?.count as number) ?? 0,
  };
}

export interface JobFormOptions {
  departments: Option[];
  locations: Option[];
  pipelines: (Option & { is_default: boolean })[];
  forms: (Option & { is_default: boolean })[];
  staff: (Option & { role: string })[];
}

export async function getJobFormOptions(): Promise<JobFormOptions> {
  await getStaff();
  const supabase = await db();
  const [departments, locations, pipelines, forms, staff] = await Promise.all([
    supabase.from("departments").select("id, name").order("position"),
    supabase.from("locations").select("id, name").order("position"),
    supabase.from("pipelines").select("id, name, is_default").order("name"),
    supabase.from("application_forms").select("id, name, is_default").order("name"),
    supabase.from("profiles").select("id, name:full_name, role").eq("is_active", true).order("full_name"),
  ]);
  return {
    departments: check(departments, "departments") as Option[],
    locations: check(locations, "locations") as Option[],
    pipelines: check(pipelines, "pipelines") as JobFormOptions["pipelines"],
    forms: check(forms, "forms") as JobFormOptions["forms"],
    staff: check(staff, "staff") as JobFormOptions["staff"],
  };
}

// ---------------------------------------------------------------------------
// Pipeline board
// ---------------------------------------------------------------------------
export interface Board {
  job: { id: string; title: string; slug: string; status: JobStatus };
  stages: Stage[];
  cards: BoardCard[];
  reasons: RejectionReason[];
}

export async function getBoard(jobId: string): Promise<Board | null> {
  await getStaff();
  const supabase = await db();
  const job = check(
    await supabase
      .from("jobs")
      .select("id, title, slug, status, pipeline_id")
      .eq("id", jobId)
      .maybeSingle(),
    "job",
  ) as Row | null;
  if (!job) return null;

  const [stages, apps, reasons] = await Promise.all([
    supabase
      .from("pipeline_stages")
      .select(STAGE_COLUMNS)
      .eq("pipeline_id", job.pipeline_id as string)
      .order("position"),
    supabase
      .from("applications")
      .select(
        `id, candidate_id, status, source, applied_at, stage_entered_at, current_stage_id,
         interview_mode, offer_step,
         candidate:candidates(first_name, last_name, email, location_text),
         reason:rejection_reasons(label),
         application_notes(count)`,
      )
      .eq("job_id", jobId)
      .order("stage_entered_at", { ascending: true }),
    supabase.from("rejection_reasons").select("*").eq("is_active", true).order("position"),
  ]);

  return {
    job: job as unknown as Board["job"],
    stages: check(stages, "stages") as Stage[],
    reasons: check(reasons, "rejection reasons") as RejectionReason[],
    cards: (check(apps, "applications") as Row[]).map((a) => {
      const c = one(a.candidate as Row | null);
      return {
        application_id: a.id as string,
        candidate_id: a.candidate_id as string,
        name: c ? `${c.first_name} ${c.last_name}` : "Unknown",
        email: (c?.email as string) ?? "",
        location: (c?.location_text as string) ?? null,
        source: a.source as string | null,
        status: a.status as BoardCard["status"],
        stage_id: a.current_stage_id as string,
        applied_at: a.applied_at as string,
        stage_entered_at: a.stage_entered_at as string,
        rejection_reason: (one(a.reason as Row | null)?.label as string) ?? null,
        notes: (one(a.application_notes as Row[] | null)?.count as number) ?? 0,
        interview_mode: (a.interview_mode as BoardCard["interview_mode"]) ?? null,
        offer_step: (a.offer_step as BoardCard["offer_step"]) ?? null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------
export async function listCandidates(query: string): Promise<CandidateListRow[]> {
  await getStaff();
  const supabase = await db();
  let request = supabase
    .from("candidates")
    .select(
      `id, first_name, last_name, email, location_text, created_at,
       applications(id, status, job:jobs(title), stage:pipeline_stages(name, color))`,
    )
    .order("created_at", { ascending: false })
    .limit(100);
  // Search on name or email. Strip characters with meaning in PostgREST filters.
  const q = query.replace(/[,()*%\\:"]/g, " ").trim();
  if (q) {
    const terms = q.split(/\s+/).slice(0, 3);
    for (const term of terms) {
      request = request.or(
        `first_name.ilike.*${term}*,last_name.ilike.*${term}*,email.ilike.*${term}*`,
      );
    }
  }
  const rows = check(await request, "candidates") as Row[];
  return rows.map((c) => ({
    id: c.id as string,
    name: `${c.first_name} ${c.last_name}`,
    email: c.email as string,
    location: c.location_text as string | null,
    created_at: c.created_at as string,
    applications: ((c.applications as Row[]) ?? []).map((a) => {
      const stage = one(a.stage as Row | null);
      return {
        id: a.id as string,
        job_title: (one(a.job as Row | null)?.title as string) ?? "",
        stage: (stage?.name as string) ?? "",
        stage_color: (stage?.color as string) ?? null,
        status: a.status as CandidateListRow["applications"][number]["status"],
      };
    }),
  }));
}

export async function getCandidate(id: string): Promise<CandidateDetail | null> {
  await getStaff();
  const supabase = await db();
  const row = check(
    await supabase
      .from("candidates")
      .select(
        `*,
         applications(
           id, status, source, applied_at, stage_entered_at, cover_letter, answers, custom_fields,
           reason:rejection_reasons(label),
           job:jobs(id, title, slug, pipeline_id, application_form_id),
           stage:pipeline_stages(${STAGE_COLUMNS}),
           events:application_stage_events(
             id, created_at, status, note,
             from_stage:pipeline_stages!from_stage_id(name),
             to_stage:pipeline_stages!to_stage_id(name),
             mover:profiles!moved_by(full_name),
             reason:rejection_reasons(label)
           ),
           notes:application_notes(id, body, created_at, author_id, author:profiles(full_name))
         )`,
      )
      .eq("id", id)
      .maybeSingle(),
    "candidate",
  ) as Row | null;
  if (!row) return null;

  const labels = await questionLabels();
  const apps = ((row.applications as Row[]) ?? []).map((a): ApplicationDetail => {
    const job = one(a.job as Row | null) ?? {};
    const formLabels = labels.byForm.get((job.application_form_id as string) ?? labels.defaultForm) ?? {};
    return {
      id: a.id as string,
      status: a.status as ApplicationDetail["status"],
      source: a.source as string | null,
      applied_at: a.applied_at as string,
      stage_entered_at: a.stage_entered_at as string,
      cover_letter: a.cover_letter as string | null,
      answers: (a.answers as Record<string, unknown>) ?? {},
      custom_fields: (a.custom_fields as Record<string, unknown>) ?? {},
      rejection_reason: (one(a.reason as Row | null)?.label as string) ?? null,
      job: job as ApplicationDetail["job"],
      stage: one(a.stage) as Stage | null,
      question_labels: { ...labels.fields, ...formLabels },
      history: ((a.events as Row[]) ?? [])
        .map((e) => ({
          id: e.id as string,
          created_at: e.created_at as string,
          from_stage: (one(e.from_stage as Row | null)?.name as string) ?? null,
          to_stage: (one(e.to_stage as Row | null)?.name as string) ?? null,
          status: (e.status as ApplicationDetail["status"]) ?? null,
          rejection_reason: (one(e.reason as Row | null)?.label as string) ?? null,
          moved_by: (one(e.mover as Row | null)?.full_name as string) ?? null,
          note: e.note as string | null,
        }))
        .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at)),
      notes: ((a.notes as Row[]) ?? [])
        .map((n) => ({
          id: n.id as string,
          body: n.body as string,
          created_at: n.created_at as string,
          author_id: n.author_id as string | null,
          author: (one(n.author as Row | null)?.full_name as string) ?? null,
        }))
        .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at)),
    };
  });
  apps.sort((x, y) => Date.parse(y.applied_at) - Date.parse(x.applied_at));

  return { ...(row as unknown as CandidateDetail), applications: apps };
}

async function questionLabels() {
  const supabase = await db();
  const [forms, fields] = await Promise.all([
    supabase.from("application_forms").select("id, is_default, application_form_questions(key, label)"),
    supabase.from("custom_field_definitions").select("key, label"),
  ]);
  const byForm = new Map<string, Record<string, string>>();
  let defaultForm = "";
  for (const f of (check(forms, "forms") as Row[]) ?? []) {
    if (f.is_default) defaultForm = f.id as string;
    byForm.set(
      f.id as string,
      Object.fromEntries(
        ((f.application_form_questions as Row[]) ?? []).map((q) => [q.key, q.label]),
      ) as Record<string, string>,
    );
  }
  const fieldLabels = Object.fromEntries(
    ((check(fields, "custom fields") as Row[]) ?? []).map((f) => [f.key, f.label]),
  ) as Record<string, string>;
  return { byForm, defaultForm, fields: fieldLabels };
}

/** A short-lived link to a candidate's resume in the private bucket. */
export async function resumeUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  await getStaff();
  const supabase = await db();
  const { data } = await supabase.storage
    .from("resumes")
    .createSignedUrl(path, 10 * 60, { download: false });
  return data?.signedUrl ?? null;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export interface Settings {
  pipelines: (Pipeline & { jobs: number })[];
  customFields: CustomField[];
  forms: ApplicationForm[];
  reasons: RejectionReason[];
  staff: StaffMember[];
  stageUsage: Record<string, number>;
}

export async function getSettings(): Promise<Settings> {
  await getStaff();
  const supabase = await db();
  const [pipelines, fields, forms, reasons, staff, usage] = await Promise.all([
    supabase
      .from("pipelines")
      .select(`id, slug, name, description, is_default, stages:pipeline_stages(${STAGE_COLUMNS}), jobs(count)`)
      .order("is_default", { ascending: false })
      .order("name"),
    supabase.from("custom_field_definitions").select("*").order("entity").order("position"),
    supabase
      .from("application_forms")
      .select(
        "id, slug, name, description, is_default, standard_fields, questions:application_form_questions(id, key, label, field_type, is_required, position)",
      )
      .order("is_default", { ascending: false })
      .order("name"),
    supabase.from("rejection_reasons").select("*").order("position"),
    supabase.from("profiles").select("id, email, full_name, job_title, role, is_active").order("full_name"),
    supabase.from("applications").select("current_stage_id").limit(10000),
  ]);
  const stageUsage: Record<string, number> = {};
  for (const a of check(usage, "applications") as Row[]) {
    const id = a.current_stage_id as string;
    stageUsage[id] = (stageUsage[id] ?? 0) + 1;
  }
  return {
    pipelines: (check(pipelines, "pipelines") as Row[]).map((p) => ({
      ...(p as unknown as Pipeline),
      stages: ((p.stages as Stage[]) ?? []).sort((a, b) => a.position - b.position),
      jobs: (one(p.jobs as Row[] | null)?.count as number) ?? 0,
    })),
    customFields: check(fields, "custom fields") as CustomField[],
    forms: (check(forms, "forms") as ApplicationForm[]).map((f) => ({
      ...f,
      questions: [...f.questions].sort((a, b) => a.position - b.position),
    })),
    reasons: check(reasons, "rejection reasons") as RejectionReason[],
    staff: check(staff, "staff") as StaffMember[],
    stageUsage,
  };
}

// ---------------------------------------------------------------------------
// Requisitions: Expected TAT, kick-off and hiring sign-off
// ---------------------------------------------------------------------------
export async function listRequisitions(): Promise<RequisitionTat[]> {
  await getStaff();
  const supabase = await db();
  const [reqs, departments, people] = await Promise.all([
    supabase.from("requisition_tat").select("*").order("opened_at", { ascending: true }),
    supabase.from("departments").select("id, name"),
    supabase.from("profiles").select("id, full_name"),
  ]);
  const deptName = new Map(
    (check(departments, "departments") as Row[]).map((d) => [d.id as string, d.name as string]),
  );
  const personName = new Map(
    (check(people, "staff") as Row[]).map((p) => [p.id as string, p.full_name as string]),
  );
  return (check(reqs, "requisitions") as Row[]).map((r) => ({
    ...(r as unknown as RequisitionTat),
    department: deptName.get(r.department_id as string) ?? null,
    hiring_manager: personName.get(r.hiring_manager_id as string) ?? null,
    recruiter: personName.get(r.recruiter_id as string) ?? null,
  }));
}

export interface KickoffPage {
  job: {
    id: string;
    title: string;
    requisition_code: string | null;
    status: JobStatus;
    opened_at: string;
    expected_tat_days: number | null;
    target_close_date: string | null;
    hiring_manager_id: string | null;
  };
  kickoff: Kickoff | null;
  signoffs: Signoff[];
  staff: (Option & { role: string })[];
}

export async function getKickoff(jobId: string): Promise<KickoffPage | null> {
  await getStaff();
  const supabase = await db();
  const job = check(
    await supabase
      .from("jobs")
      .select("id, title, requisition_code, status, opened_at, expected_tat_days, target_close_date, hiring_manager_id")
      .eq("id", jobId)
      .maybeSingle(),
    "job",
  ) as KickoffPage["job"] | null;
  if (!job) return null;
  const [kickoff, signoffs, staff] = await Promise.all([
    supabase.from("requisition_kickoffs").select("*").eq("job_id", jobId).maybeSingle(),
    supabase
      .from("requisition_signoffs")
      .select("*, approver:profiles!approver_id(full_name)")
      .eq("job_id", jobId)
      .order("position")
      .order("created_at"),
    supabase.from("profiles").select("id, name:full_name, role").eq("is_active", true).order("full_name"),
  ]);
  return {
    job,
    kickoff: check(kickoff, "kick-off") as Kickoff | null,
    signoffs: (check(signoffs, "sign-offs") as Row[]).map((s) => ({
      ...(s as unknown as Signoff),
      approver: (one(s.approver as Row | null)?.full_name as string) ?? null,
    })),
    staff: check(staff, "staff") as KickoffPage["staff"],
  };
}

/** Sign-offs waiting on the signed-in person. */
export async function myPendingSignoffs(): Promise<
  { id: string; label: string; job_id: string; job: string; requisition_code: string | null }[]
> {
  const staff = await getStaff();
  const supabase = await db();
  const rows = check(
    await supabase
      .from("requisition_signoffs")
      .select("id, label, job_id, job:jobs(title, requisition_code)")
      .eq("approver_id", staff.id)
      .eq("status", "pending"),
    "sign-offs",
  ) as Row[];
  return rows.map((r) => {
    const job = one(r.job as Row | null);
    return {
      id: r.id as string,
      label: r.label as string,
      job_id: r.job_id as string,
      job: (job?.title as string) ?? "",
      requisition_code: (job?.requisition_code as string) ?? null,
    };
  });
}
