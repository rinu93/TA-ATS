"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import { CAREERS_TAG } from "@/lib/careers/data";
import { createServerSupabase } from "@/lib/supabase/server";

import { db, getStaff, requireRole } from "./auth";
import { zonedToIso } from "./format";
import { parseJobForm, safeNext, slugify, type JobErrors } from "./job-input";
import {
  isTheme,
  OFFER_STEPS,
  type InterviewMode,
  type JobStatus,
  type OfferStep,
  type StaffRole,
  type StageCategory,
} from "./types";

/**
 * ATS mutations. Each one checks the caller's role first (fast, friendly
 * error), then writes as that user so RLS and the workflow functions in
 * migration 0500 enforce the same rules again in the database.
 */

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function uuid(form: FormData, name: string): string | null {
  const v = str(form, name);
  return UUID.test(v) ? v : null;
}

function dbError(error: { message: string; code?: string }): ActionResult {
  if (error.code === "42501") return { ok: false, error: "You don't have permission to do that." };
  if (error.code === "23505") return { ok: false, error: "That already exists." };
  if (error.code === "23503") {
    return { ok: false, error: "It's still in use, so it can't be removed." };
  }
  // Messages raised by our own functions (22023, P0002) are written for people.
  if (error.code === "22023" || error.code === "P0002") return { ok: false, error: error.message };
  // Our triggers raise 23514 with a sentence; Postgres's own check messages don't read well.
  if (error.code === "23514" && !error.message.startsWith("new row")) {
    return { ok: false, error: error.message };
  }
  console.error("ATS action failed", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------
export type SignInState = { error: string | null; email: string };

export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = str(form, "email");
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  if (!email || !password) return { error: "Enter your email and password.", email };

  const supabase = await createServerSupabase();
  if (!supabase) return { error: "Sign-in isn't available: Supabase is not configured.", email };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "That email and password don't match.", email };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return { error: "Your account doesn't have access to the ATS. Ask an admin.", email };
  }
  redirect(safeNext(form.get("next")));
}

export async function signOut(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase?.auth.signOut();
  redirect("/ats/login");
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------
export async function moveApplication(
  applicationId: string,
  stageId: string,
  note?: string,
): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  if (!UUID.test(applicationId) || !UUID.test(stageId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { error } = await supabase.rpc("move_application", {
    p_application_id: applicationId,
    p_stage_id: stageId,
    p_note: note?.slice(0, 2000) || null,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function rejectApplication(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  const applicationId = uuid(form, "application_id");
  const reasonId = uuid(form, "rejection_reason_id");
  if (!applicationId) return { ok: false, error: "Invalid request." };
  if (!reasonId) return { ok: false, error: "Choose a rejection reason." };
  const supabase = await db();
  const { error } = await supabase.rpc("reject_application", {
    p_application_id: applicationId,
    p_rejection_reason_id: reasonId,
    p_note: str(form, "note").slice(0, 2000) || null,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Candidate rejected." };
}

export async function reopenApplication(applicationId: string): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  if (!UUID.test(applicationId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { error } = await supabase.rpc("reopen_application", { p_application_id: applicationId });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function addNote(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await getStaff(); // every staff role can add notes
  const applicationId = uuid(form, "application_id");
  const body = str(form, "body");
  if (!applicationId) return { ok: false, error: "Invalid request." };
  if (!body) return { ok: false, error: "Write a note first." };
  if (body.length > 10000) return { ok: false, error: "Keep notes under 10,000 characters." };
  const supabase = await db();
  const { error } = await supabase.from("application_notes").insert({ application_id: applicationId, body });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Note added." };
}

export async function deleteNote(noteId: string): Promise<ActionResult> {
  await getStaff();
  if (!UUID.test(noteId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { error, count } = await supabase
    .from("application_notes")
    .delete({ count: "exact" })
    .eq("id", noteId);
  if (error) return dbError(error);
  if (!count) return { ok: false, error: "You can only delete your own notes." };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------
export type JobFormState = { errors: JobErrors; error: string | null; saved: boolean };

export async function saveJob(
  jobId: string | null,
  _prev: JobFormState,
  form: FormData,
): Promise<JobFormState> {
  await requireRole("admin", "recruiter");
  const parsed = parseJobForm(form);
  if (!parsed.ok) {
    return { errors: parsed.errors, error: "Fix the highlighted fields.", saved: false };
  }
  const { location_ids, ...job } = parsed.value;
  const supabase = await db();

  if (jobId && !UUID.test(jobId)) return { errors: {}, error: "Invalid job.", saved: false };
  const result = jobId
    ? await supabase.from("jobs").update(job).eq("id", jobId).select("id").single()
    : await supabase.from("jobs").insert(job).select("id").single();
  if (result.error) {
    if (result.error.code === "23505") {
      const field = result.error.message.includes("requisition") ? "requisition_code" : "slug";
      return {
        errors: { [field]: field === "slug" ? "Another job already uses this URL" : "Already used by another job" },
        error: "Fix the highlighted fields.",
        saved: false,
      };
    }
    const r = dbError(result.error);
    return { errors: {}, error: r.ok ? null : r.error, saved: false };
  }
  const id = result.data.id as string;

  // Replace locations: delete those not chosen, add the new ones.
  const del = supabase.from("job_locations").delete().eq("job_id", id);
  const { error: delError } = location_ids.length
    ? await del.not("location_id", "in", `(${location_ids.join(",")})`)
    : await del;
  if (delError) return { errors: {}, error: "Saved, but locations failed to update.", saved: false };
  if (location_ids.length) {
    const { error } = await supabase
      .from("job_locations")
      .upsert(location_ids.map((location_id) => ({ job_id: id, location_id })), {
        onConflict: "job_id,location_id",
        ignoreDuplicates: true,
      });
    if (error) return { errors: {}, error: "Saved, but locations failed to update.", saved: false };
  }

  updateTag(CAREERS_TAG); // the careers site shows the change right away
  if (!jobId) redirect(`/ats/jobs/${id}?created=1`);
  return { errors: {}, error: null, saved: true };
}

export async function setJobStatus(jobId: string, status: JobStatus): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  if (!UUID.test(jobId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  if (status === "open") {
    const { data } = await supabase
      .from("jobs")
      .select("description_md, closes_at, job_locations(location_id)")
      .eq("id", jobId)
      .single();
    if (!data?.job_locations?.length || (data.description_md ?? "").length < 50) {
      return { ok: false, error: "Add a description and at least one location before opening." };
    }
    if (data.closes_at && Date.parse(data.closes_at) <= Date.now()) {
      return { ok: false, error: "The closing date has passed. Change it before reopening." };
    }
  }
  const { error } = await supabase.from("jobs").update({ status }).eq("id", jobId);
  if (error) return dbError(error);
  updateTag(CAREERS_TAG);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Settings (admins only; RLS also allows only admins to write these tables)
// ---------------------------------------------------------------------------
const CATEGORIES: StageCategory[] = ["applied", "screening", "interview", "assessment", "offer", "hired", "rejected"];
const TERMINAL: StageCategory[] = ["hired", "rejected"];

export async function saveStage(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const id = uuid(form, "id");
  const name = str(form, "name");
  const color = str(form, "color");
  const slaRaw = str(form, "sla_days");
  const sla = slaRaw ? Number(slaRaw) : null;
  if (!id) return { ok: false, error: "Invalid request." };
  if (!name || name.length > 60) return { ok: false, error: "Enter a stage name (up to 60 characters)." };
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) return { ok: false, error: "Pick a colour." };
  if (sla !== null && (!Number.isInteger(sla) || sla < 1 || sla > 365)) {
    return { ok: false, error: "SLA must be 1 to 365 days, or empty." };
  }
  const supabase = await db();
  const { error } = await supabase
    .from("pipeline_stages")
    .update({ name, color: color || null, sla_days: sla })
    .eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Stage saved." };
}

export async function addStage(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const pipelineId = uuid(form, "pipeline_id");
  const name = str(form, "name");
  const category = str(form, "category") as StageCategory;
  if (!pipelineId) return { ok: false, error: "Invalid request." };
  if (!name || name.length > 60) return { ok: false, error: "Enter a stage name (up to 60 characters)." };
  if (!CATEGORIES.includes(category) || category === "applied" || TERMINAL.includes(category)) {
    return { ok: false, error: "Choose a category for the new stage." };
  }
  const slug = slugify(name);
  if (!slug) return { ok: false, error: "Use letters or numbers in the stage name." };

  const supabase = await db();
  const { data: stages, error } = await supabase
    .from("pipeline_stages")
    .select("id, position, category")
    .eq("pipeline_id", pipelineId)
    .order("position");
  if (error) return dbError(error);
  // New stages go just before the terminal stages (hired / rejected).
  const firstTerminal = stages.findIndex((s) => TERMINAL.includes(s.category as StageCategory));
  const insertAt = firstTerminal === -1 ? stages.length : firstTerminal;
  const after = stages.slice(insertAt);
  // Shift later stages up (the position constraint is deferred, so the
  // updates can pass through duplicate positions).
  for (const s of [...after].reverse()) {
    const { error: e } = await supabase
      .from("pipeline_stages")
      .update({ position: s.position + 1 })
      .eq("id", s.id);
    if (e) return dbError(e);
  }
  const position = insertAt === 0 ? 0 : stages[insertAt - 1].position + 1;
  const { error: insertError } = await supabase
    .from("pipeline_stages")
    .insert({ pipeline_id: pipelineId, name, slug, category, position, color: "#64748b" });
  if (insertError) return dbError(insertError);
  refresh();
  return { ok: true, message: "Stage added." };
}

export async function moveStage(stageId: string, direction: "up" | "down"): Promise<ActionResult> {
  await requireRole("admin");
  if (!UUID.test(stageId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("pipeline_id")
    .eq("id", stageId)
    .single();
  if (!stage) return { ok: false, error: "Stage not found." };
  const { data: stages } = await supabase
    .from("pipeline_stages")
    .select("id, position, category")
    .eq("pipeline_id", stage.pipeline_id)
    .order("position");
  const list = stages ?? [];
  const i = list.findIndex((s) => s.id === stageId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  const a = list[i];
  const b = list[j];
  // Applied stays first and terminal stages stay last (same rules as ta-data).
  if ([a, b].some((s) => s.category === "applied" || TERMINAL.includes(s.category as StageCategory))) {
    return { ok: false, error: "The first stage and hired/rejected stages stay where they are." };
  }
  const { error } = await supabase.rpc("swap_stage_positions", { p_a: a.id, p_b: b.id });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function deleteStage(stageId: string): Promise<ActionResult> {
  await requireRole("admin");
  if (!UUID.test(stageId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("category")
    .eq("id", stageId)
    .single();
  if (!stage) return { ok: false, error: "Stage not found." };
  if (stage.category === "applied" || stage.category === "hired") {
    return { ok: false, error: "Every pipeline needs its first stage and a hired stage." };
  }
  const { error } = await supabase.from("pipeline_stages").delete().eq("id", stageId);
  if (error) {
    return error.code === "23503"
      ? { ok: false, error: "Candidates are in this stage. Move them before deleting it." }
      : dbError(error);
  }
  refresh();
  return { ok: true };
}

export async function addRejectionReason(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const label = str(form, "label");
  const rejectedBy = str(form, "rejected_by");
  if (!label || label.length > 80) return { ok: false, error: "Enter a reason (up to 80 characters)." };
  if (rejectedBy !== "company" && rejectedBy !== "candidate") return { ok: false, error: "Choose who rejected." };
  const slug = slugify(label);
  if (!slug) return { ok: false, error: "Use letters or numbers in the reason." };
  const supabase = await db();
  const { data: last } = await supabase
    .from("rejection_reasons")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("rejection_reasons")
    .insert({ label, slug, rejected_by: rejectedBy, position: (last?.position ?? 0) + 1 });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Reason added." };
}

export async function setActive(
  table: "rejection_reasons" | "custom_field_definitions",
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  await requireRole("admin");
  if (!UUID.test(id) || !["rejection_reasons", "custom_field_definitions"].includes(table)) {
    return { ok: false, error: "Invalid request." };
  }
  const supabase = await db();
  const { error } = await supabase.from(table).update({ is_active: isActive }).eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

const STANDARD_FIELDS = ["phone", "location", "linkedin_url", "portfolio_url", "resume", "cover_letter"];

export async function saveStandardFields(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const formId = uuid(form, "form_id");
  if (!formId) return { ok: false, error: "Invalid request." };
  const config: Record<string, string> = {};
  for (const field of STANDARD_FIELDS) {
    const mode = str(form, field);
    if (!["required", "optional", "hidden"].includes(mode)) return { ok: false, error: "Invalid field setting." };
    config[field] = mode;
  }
  const supabase = await db();
  const { error } = await supabase.from("application_forms").update({ standard_fields: config }).eq("id", formId);
  if (error) return dbError(error);
  updateTag(CAREERS_TAG); // the apply form on the careers site changes
  return { ok: true, message: "Form saved." };
}

const ROLES: StaffRole[] = ["admin", "recruiter", "hiring_manager", "interviewer"];

export async function updateStaff(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await requireRole("admin");
  const id = uuid(form, "id");
  const role = str(form, "role") as StaffRole;
  const isActive = form.get("is_active") === "on";
  if (!id || !ROLES.includes(role)) return { ok: false, error: "Invalid request." };
  if (id === me.id && (role !== "admin" || !isActive)) {
    return { ok: false, error: "You can't remove your own admin access. Ask another admin." };
  }
  const supabase = await db();
  const { error } = await supabase.from("profiles").update({ role, is_active: isActive }).eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Saved." };
}

const FIELD_TYPES = [
  "text", "long_text", "number", "date", "boolean", "single_select", "multi_select",
  "url", "email", "phone", "file",
]; // prettier-ignore

export async function addCustomField(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const entity = str(form, "entity");
  const label = str(form, "label");
  const fieldType = str(form, "field_type");
  const helpText = str(form, "help_text") || null;
  if (!["candidate", "application", "job"].includes(entity)) return { ok: false, error: "Choose what the field is on." };
  if (!label || label.length > 80) return { ok: false, error: "Enter a label (up to 80 characters)." };
  if (!FIELD_TYPES.includes(fieldType)) return { ok: false, error: "Choose a field type." };
  const key = slugify(label).replace(/-/g, "_").replace(/^[^a-z]+/, "").slice(0, 63);
  if (!key) return { ok: false, error: "Start the label with a letter." };

  const isSelect = fieldType === "single_select" || fieldType === "multi_select";
  const lines = str(form, "options")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (isSelect && lines.length < 2) return { ok: false, error: "Add at least two options, one per line." };
  const options = isSelect
    ? lines.map((label) => ({ value: slugify(label).replace(/-/g, "_") || label, label }))
    : [];
  if (new Set(options.map((o) => o.value)).size !== options.length) {
    return { ok: false, error: "Each option must be different." };
  }

  const supabase = await db();
  const { data: last } = await supabase
    .from("custom_field_definitions")
    .select("position")
    .eq("entity", entity)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("custom_field_definitions").insert({
    entity,
    key,
    label,
    field_type: fieldType,
    options,
    help_text: helpText,
    position: (last?.position ?? 0) + 1,
  });
  if (error) {
    return error.code === "23505"
      ? { ok: false, error: `A ${entity} field with the key "${key}" already exists.` }
      : dbError(error);
  }
  refresh();
  return { ok: true, message: "Field added." };
}

// ---------------------------------------------------------------------------
// Appearance: each person picks their own theme
// ---------------------------------------------------------------------------
export async function setTheme(theme: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!isTheme(theme)) return { ok: false, error: "Choose one of the themes." };
  const supabase = await db();
  const { error } = await supabase.from("profiles").update({ theme }).eq("id", staff.id);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Interview mode and offer steps (rules enforced by set_application_details)
// ---------------------------------------------------------------------------
export async function setInterviewMode(applicationId: string, mode: InterviewMode): Promise<ActionResult> {
  await requireRole("admin", "recruiter", "scheduler");
  if (!UUID.test(applicationId) || (mode !== "f2f" && mode !== "virtual")) {
    return { ok: false, error: "Invalid request." };
  }
  const supabase = await db();
  const { error } = await supabase.rpc("set_application_details", {
    p_application_id: applicationId,
    p_interview_mode: mode,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function setOfferStep(applicationId: string, step: OfferStep): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  if (!UUID.test(applicationId) || !OFFER_STEPS.includes(step)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { error } = await supabase.rpc("set_application_details", {
    p_application_id: applicationId,
    p_offer_step: step,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Requisition kick-off and hiring sign-off
// ---------------------------------------------------------------------------
function lines(form: FormData, name: string): string[] {
  return str(form, name)
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((l) => l.slice(0, 300));
}

export async function saveKickoff(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  const jobId = uuid(form, "job_id");
  if (!jobId) return { ok: false, error: "Invalid request." };
  const meetingRaw = str(form, "meeting_at");
  const meeting_at = meetingRaw ? zonedToIso(meetingRaw) : null;
  if (meetingRaw && !meeting_at) return { ok: false, error: "Enter a valid meeting date and time." };
  const tatRaw = str(form, "expected_tat_days");
  const tat = tatRaw ? Number(tatRaw) : null;
  if (tat !== null && (!Number.isInteger(tat) || tat < 1 || tat > 365)) {
    return { ok: false, error: "Expected TAT must be a whole number of days from 1 to 365." };
  }
  const held = form.get("held") === "on";
  const supabase = await db();
  const { data: existing } = await supabase
    .from("requisition_kickoffs")
    .select("held_at")
    .eq("job_id", jobId)
    .maybeSingle();
  const { error } = await supabase.from("requisition_kickoffs").upsert(
    {
      job_id: jobId,
      meeting_at,
      meeting_location: str(form, "meeting_location").slice(0, 200) || null,
      attendees: str(form, "attendees").slice(0, 1000) || null,
      must_haves: lines(form, "must_haves"),
      nice_to_haves: lines(form, "nice_to_haves"),
      sourcing_plan: str(form, "sourcing_plan").slice(0, 5000) || null,
      notes: str(form, "notes").slice(0, 10000) || null,
      held_at: held ? (existing?.held_at ?? new Date().toISOString()) : null,
    },
    { onConflict: "job_id" },
  );
  if (error) return dbError(error);
  const { error: jobError } = await supabase.from("jobs").update({ expected_tat_days: tat }).eq("id", jobId);
  if (jobError) return dbError(jobError);
  refresh();
  return { ok: true, message: "Kick-off saved." };
}

export async function addSignoff(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  const jobId = uuid(form, "job_id");
  const label = str(form, "label");
  if (!jobId) return { ok: false, error: "Invalid request." };
  if (!label || label.length > 80) return { ok: false, error: "Name the sign-off (up to 80 characters)." };
  const supabase = await db();
  const { count } = await supabase
    .from("requisition_signoffs")
    .select("id", { count: "exact", head: true })
    .eq("job_id", jobId);
  const { error } = await supabase.from("requisition_signoffs").insert({
    job_id: jobId,
    label,
    approver_id: uuid(form, "approver_id"),
    position: count ?? 0,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Sign-off added." };
}

export async function removeSignoff(signoffId: string): Promise<ActionResult> {
  await requireRole("admin", "recruiter");
  if (!UUID.test(signoffId)) return { ok: false, error: "Invalid request." };
  const supabase = await db();
  const { error } = await supabase.from("requisition_signoffs").delete().eq("id", signoffId);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function decideSignoff(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await getStaff(); // the named approver may be any role; decide_signoff checks who
  const signoffId = uuid(form, "signoff_id");
  const decision = str(form, "decision");
  if (!signoffId || (decision !== "approve" && decision !== "decline")) {
    return { ok: false, error: "Invalid request." };
  }
  const supabase = await db();
  const { error } = await supabase.rpc("decide_signoff", {
    p_signoff_id: signoffId,
    p_approve: decision === "approve",
    p_comment: str(form, "comment").slice(0, 2000) || null,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: decision === "approve" ? "Approved." : "Declined." };
}
