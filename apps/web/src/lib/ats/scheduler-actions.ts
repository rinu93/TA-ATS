"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { zonedToInstant } from "@/lib/scheduling/time";

import type { ActionResult } from "./actions";
import { db, getStaff, requireRole } from "./auth";

/**
 * Scheduler mutations. Each checks the caller's role first for a friendly
 * error, then calls the SQL functions in migration 0800, which apply every
 * scheduling rule again (free panel, buffers, daily limits, rooms, hours).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function str(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function uuid(form: FormData, name: string): string | null {
  const v = str(form, name);
  return UUID.test(v) ? v : null;
}

function instants(form: FormData, name: string): string[] {
  return [
    ...new Set(
      form
        .getAll(name)
        .filter((v): v is string => typeof v === "string" && ISO.test(v))
        .map((v) => new Date(v).toISOString()),
    ),
  ];
}

function fail(error: string): ActionResult {
  return { ok: false, error };
}

function dbError(error: { message: string; code?: string }): ActionResult {
  if (error.code === "42501") return fail("You don't have permission to do that.");
  // Our functions raise these with a sentence written for people.
  if (["22023", "P0002", "23505"].includes(error.code ?? "")) return fail(error.message);
  if (error.code === "23514" && !error.message.startsWith("new row")) return fail(error.message);
  if (error.code === "23P01") return fail("That room is already booked then.");
  console.error("Scheduler action failed", error);
  return fail("Something went wrong. Please try again.");
}

async function timeZone(): Promise<string> {
  const supabase = await db();
  const { data } = await supabase.from("scheduling_settings").select("timezone").maybeSingle();
  return (data?.timezone as string) ?? "Asia/Kolkata";
}

// ---------------------------------------------------------------------------
// Book an interview, or send the candidate times to choose from
// ---------------------------------------------------------------------------
interface PanelEntry {
  profile_id: string;
  is_required: boolean;
  focus: string | null;
}

function readPanel(form: FormData): PanelEntry[] | null {
  try {
    const raw = JSON.parse(str(form, "panel") || "[]") as unknown;
    if (!Array.isArray(raw)) return null;
    const panel = raw
      .filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
      .map((p) => ({
        profile_id: String(p.profile_id ?? ""),
        is_required: p.is_required !== false,
        focus: typeof p.focus === "string" && p.focus.trim() ? p.focus.trim().slice(0, 120) : null,
      }));
    return panel.every((p) => UUID.test(p.profile_id)) ? panel.slice(0, 12) : null;
  } catch {
    return null;
  }
}

export async function bookInterview(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin", "recruiter", "scheduler");
  const applicationId = uuid(form, "application_id");
  const mode = str(form, "mode");
  const duration = Number(str(form, "duration"));
  const panel = readPanel(form);
  const intent = str(form, "intent");
  const slots = instants(form, "slot");
  if (!applicationId || (mode !== "f2f" && mode !== "virtual") || !panel) return fail("Invalid request.");
  if (!Number.isInteger(duration) || duration < 15 || duration > 480) return fail("Choose a duration.");
  if (panel.length === 0) return fail("Add at least one interviewer.");
  if (slots.length === 0) return fail(intent === "offer" ? "Tick the times to offer." : "Choose a time.");
  if (intent === "book" && slots.length !== 1) return fail("Choose one time to book.");
  if (intent === "offer" && slots.length > 12) return fail("Offer at most 12 times.");
  const meetingUrl = str(form, "meeting_url");
  if (meetingUrl && !/^https:\/\/\S+$/.test(meetingUrl)) return fail("The video link must start with https://");

  const supabase = await db();
  const { data, error } = await supabase.rpc("schedule_interview", {
    p_application_id: applicationId,
    p_mode: mode,
    p_duration_minutes: duration,
    p_panel: panel,
    p_starts_at: intent === "book" ? slots[0] : null,
    p_offered_slots: intent === "offer" ? slots : null,
    p_location_id: mode === "f2f" ? uuid(form, "location_id") : null,
    p_room_id: mode === "f2f" ? uuid(form, "room_id") : null,
    p_meeting_url: mode === "virtual" ? meetingUrl || null : null,
    p_notes: str(form, "notes").slice(0, 5000) || null,
    p_need_screen: form.get("need_screen") === "on",
  });
  if (error) return dbError(error);
  redirect(`/ats/scheduler/interviews/${data as string}?done=${intent === "offer" ? "offered" : "booked"}`);
}

// ---------------------------------------------------------------------------
// Change an interview
// ---------------------------------------------------------------------------
export async function changeInterview(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin", "recruiter", "scheduler");
  const interviewId = uuid(form, "interview_id");
  const intent = str(form, "intent");
  const slots = instants(form, "slot");
  if (!interviewId) return fail("Invalid request.");
  if (slots.length === 0) return fail(intent === "offer" ? "Tick the times to offer." : "Choose a time.");
  const supabase = await db();
  if (intent === "offer") {
    if (slots.length > 12) return fail("Offer at most 12 times.");
    const { error } = await supabase.rpc("offer_interview_slots", { p_interview_id: interviewId, p_slots: slots });
    if (error) return dbError(error);
    redirect(`/ats/scheduler/interviews/${interviewId}?done=offered`);
  }
  if (slots.length !== 1) return fail("Choose one time.");
  const { error } = await supabase.rpc("reschedule_interview", {
    p_interview_id: interviewId,
    p_starts_at: slots[0],
    p_room_id: null,
    p_meeting_url: null,
  });
  if (error) return dbError(error);
  redirect(`/ats/scheduler/interviews/${interviewId}?done=moved`);
}

/** One-click fix from the conflicts card: move an interview to a suggested time. */
export async function applyFix(interviewId: string, startsAt: string): Promise<ActionResult> {
  await requireRole("admin", "recruiter", "scheduler");
  if (!UUID.test(interviewId) || !ISO.test(startsAt)) return fail("Invalid request.");
  const supabase = await db();
  const { error } = await supabase.rpc("reschedule_interview", {
    p_interview_id: interviewId,
    p_starts_at: new Date(startsAt).toISOString(),
    p_room_id: null,
    p_meeting_url: null,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Moved." };
}

export async function setInterviewOutcome(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await getStaff(); // panelists may mark their own interview completed; the database checks who
  const interviewId = uuid(form, "interview_id");
  const status = str(form, "status");
  if (!interviewId || !["completed", "no_show", "cancelled"].includes(status)) return fail("Invalid request.");
  const supabase = await db();
  const { error } = await supabase.rpc("set_interview_status", {
    p_interview_id: interviewId,
    p_status: status,
    p_reason: str(form, "reason").slice(0, 500) || null,
  });
  if (error) return dbError(error);
  refresh();
  return {
    ok: true,
    message: status === "cancelled" ? "Interview cancelled." : status === "no_show" ? "Marked as a no-show." : "Marked as completed.",
  };
}

// ---------------------------------------------------------------------------
// Time away
// ---------------------------------------------------------------------------
export async function addTimeAway(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  const tz = await timeZone();
  const fromDate = str(form, "from_date");
  const toDate = str(form, "to_date") || fromDate;
  const allDay = form.get("all_day") === "on";
  const starts = zonedToInstant(fromDate, allDay ? "00:00" : str(form, "from_time"), tz);
  const ends = allDay
    ? zonedToInstant(toDate, "23:59", tz)
    : zonedToInstant(toDate, str(form, "to_time"), tz);
  if (!starts || !ends) return fail("Enter a valid start and end.");
  if (ends <= starts) return fail("The end must be after the start.");
  const forWhom = uuid(form, "profile_id") ?? staff.id;
  const supabase = await db();
  const { error } = await supabase.from("staff_time_away").insert({
    profile_id: forWhom,
    starts_at: starts,
    ends_at: ends,
    reason: str(form, "reason").slice(0, 200) || null,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Time away added. Suggestions now skip it." };
}

export async function removeTimeAway(id: string): Promise<ActionResult> {
  await getStaff();
  if (!UUID.test(id)) return fail("Invalid request.");
  const supabase = await db();
  const { error } = await supabase.from("staff_time_away").delete().eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Settings: scheduling rules and rooms (admins)
// ---------------------------------------------------------------------------
function int(form: FormData, name: string, min: number, max: number): number | null {
  const n = Number(str(form, name));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export async function saveSchedulingRules(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const workDays = form
    .getAll("work_days")
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  const dayStart = str(form, "day_start");
  const dayEnd = str(form, "day_end");
  const values = {
    work_days: [...new Set(workDays)].sort(),
    day_start: dayStart,
    day_end: dayEnd,
    slot_step_minutes: int(form, "slot_step_minutes", 15, 120),
    buffer_minutes: int(form, "buffer_minutes", 0, 120),
    max_per_interviewer_per_day: int(form, "max_per_interviewer_per_day", 1, 12),
    min_notice_hours: int(form, "min_notice_hours", 0, 168),
    self_schedule_hold_hours: int(form, "self_schedule_hold_hours", 1, 336),
  };
  if (values.work_days.length === 0) return fail("Choose at least one working day.");
  if (!/^\d{2}:\d{2}$/.test(dayStart) || !/^\d{2}:\d{2}$/.test(dayEnd) || dayEnd <= dayStart) {
    return fail("Working hours must end after they start.");
  }
  if (Object.values(values).some((v) => v === null)) return fail("Check the numbers: one is out of range.");
  const supabase = await db();
  const { error } = await supabase.from("scheduling_settings").update(values).eq("id", true);
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: "Scheduling rules saved." };
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function saveRoom(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireRole("admin");
  const id = uuid(form, "id");
  const locationId = uuid(form, "location_id");
  const name = str(form, "name");
  const seats = int(form, "seats", 1, 100);
  if (!locationId) return fail("Choose the office.");
  if (!name || name.length > 80) return fail("Name the room (up to 80 characters).");
  if (seats === null) return fail("Seats must be 1 to 100.");
  const row = {
    location_id: locationId,
    name,
    floor: str(form, "floor").slice(0, 40) || null,
    seats,
    has_screen: form.get("has_screen") === "on",
    is_active: id ? form.get("is_active") === "on" : true,
  };
  const supabase = await db();
  const { error } = id
    ? await supabase.from("interview_rooms").update(row).eq("id", id)
    : await supabase.from("interview_rooms").insert({ ...row, slug: `${slugify(name)}-${Date.now().toString(36)}` });
  if (error) return dbError(error);
  refresh();
  return { ok: true, message: id ? "Room saved." : "Room added." };
}
