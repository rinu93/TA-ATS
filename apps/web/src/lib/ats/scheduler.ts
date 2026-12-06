import "server-only";

import { addDays, upcomingWorkWeek, weekStart, zonedParts, zonedToInstant, type SuggestedSlot } from "@/lib/scheduling/time";

import { db, getStaff } from "./auth";
import {
  canSchedule,
  type Conflict,
  type Interview,
  type InterviewMode,
  type JobStatus,
  type Office,
  type QueueRow,
  type SchedulingSettings,
  type StaffRole,
  type TatStatus,
  type TimeAway,
} from "./types";

/**
 * Scheduler reads. Like every ATS read they run at request time as the
 * signed-in user (RLS applies) and are never cached across users.
 */

type Row = Record<string, unknown>;

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Failed to load ${what}: ${result.error.message}`);
  return result.data as T;
}

function one(value: unknown): Row | null {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? null;
  return (value as Row | null | undefined) ?? null;
}

const hhmm = (t: unknown) => String(t ?? "").slice(0, 5);

export const INTERVIEW_SELECT = `
  id, application_id, status, mode, duration_minutes, starts_at, ends_at, meeting_url,
  offered_slots, self_schedule_token, self_schedule_expires_at, candidate_note,
  booked_by_candidate, notes, cancel_reason, created_at, room_id, location_id,
  location:locations(name, city, address),
  room:interview_rooms(name, floor),
  stage:pipeline_stages(name),
  application:applications(candidate_id, candidate:candidates(first_name, last_name, email),
                           job:jobs(id, title, requisition_code)),
  panel:interview_panelists(profile_id, is_required, focus, person:profiles(full_name, role, job_title))`;

export function toInterview(r: Row): Interview {
  const app = one(r.application);
  const cand = one(app?.candidate);
  const job = one(app?.job);
  const loc = one(r.location);
  const room = one(r.room);
  const stage = one(r.stage);
  const panel = ((r.panel as Row[] | null) ?? []).map((p) => {
    const person = one(p.person);
    return {
      profile_id: p.profile_id as string,
      name: (person?.full_name as string) ?? "Former staff",
      role: (person?.role as StaffRole) ?? null,
      job_title: (person?.job_title as string) ?? null,
      is_required: Boolean(p.is_required),
      focus: (p.focus as string) ?? null,
    };
  });
  panel.sort((a, b) => Number(b.is_required) - Number(a.is_required) || a.name.localeCompare(b.name));
  return {
    id: r.id as string,
    application_id: r.application_id as string,
    candidate_id: (app?.candidate_id as string) ?? "",
    candidate_name: cand ? `${cand.first_name} ${cand.last_name}` : "Candidate",
    candidate_email: (cand?.email as string) ?? null,
    job_id: (job?.id as string) ?? "",
    job_title: (job?.title as string) ?? "",
    requisition_code: (job?.requisition_code as string) ?? null,
    stage_name: (stage?.name as string) ?? null,
    status: r.status as Interview["status"],
    mode: r.mode as InterviewMode,
    duration_minutes: r.duration_minutes as number,
    starts_at: (r.starts_at as string) ?? null,
    ends_at: (r.ends_at as string) ?? null,
    location_id: (r.location_id as string) ?? null,
    location_name: (loc?.name as string) ?? null,
    location_address: (loc?.address as string) ?? null,
    room_id: (r.room_id as string) ?? null,
    room_name: (room?.name as string) ?? null,
    room_floor: (room?.floor as string) ?? null,
    meeting_url: (r.meeting_url as string) ?? null,
    offered_slots: (r.offered_slots as string[]) ?? [],
    self_schedule_token: (r.self_schedule_token as string) ?? null,
    self_schedule_expires_at: (r.self_schedule_expires_at as string) ?? null,
    candidate_note: (r.candidate_note as string) ?? null,
    booked_by_candidate: Boolean(r.booked_by_candidate),
    notes: (r.notes as string) ?? null,
    cancel_reason: (r.cancel_reason as string) ?? null,
    created_at: r.created_at as string,
    panel,
  };
}

// ---------------------------------------------------------------------------
// Settings, offices and rooms
// ---------------------------------------------------------------------------
export interface SchedulingSetup {
  settings: SchedulingSettings;
  offices: Office[];
}

export async function getSchedulingSetup(): Promise<SchedulingSetup> {
  await getStaff();
  const supabase = await db();
  const [settings, locations, rooms] = await Promise.all([
    supabase.from("scheduling_settings").select("*").maybeSingle(),
    supabase
      .from("locations")
      .select("id, name, city, address, is_headquarters, is_remote, position")
      .eq("is_remote", false)
      .order("is_headquarters", { ascending: false })
      .order("position"),
    supabase.from("interview_rooms").select("*").order("position").order("name"),
  ]);
  const s = (check(settings, "scheduling settings") as Row | null) ?? {};
  const roomRows = check(rooms, "rooms") as Office["rooms"];
  return {
    settings: {
      timezone: (s.timezone as string) ?? "Asia/Kolkata",
      work_days: (s.work_days as number[]) ?? [1, 2, 3, 4, 5],
      day_start: hhmm(s.day_start ?? "10:00"),
      day_end: hhmm(s.day_end ?? "18:00"),
      slot_step_minutes: (s.slot_step_minutes as number) ?? 30,
      buffer_minutes: (s.buffer_minutes as number) ?? 15,
      max_per_interviewer_per_day: (s.max_per_interviewer_per_day as number) ?? 3,
      min_notice_hours: (s.min_notice_hours as number) ?? 4,
      self_schedule_hold_hours: (s.self_schedule_hold_hours as number) ?? 48,
    },
    offices: (check(locations, "locations") as Row[]).map((l) => ({
      id: l.id as string,
      name: l.name as string,
      city: (l.city as string) ?? null,
      address: (l.address as string) ?? null,
      is_headquarters: Boolean(l.is_headquarters),
      rooms: roomRows.filter((r) => r.location_id === l.id),
    })),
  };
}

// ---------------------------------------------------------------------------
// Slot suggestions (rules in SQL: suggest_interview_slots)
// ---------------------------------------------------------------------------
export async function suggestSlots(input: {
  panel: string[];
  duration: number;
  locationId: string | null;
  needScreen: boolean;
  from: string;
  days: number;
  excludeInterview?: string | null;
  limit?: number;
}): Promise<{ slots: SuggestedSlot[]; error: string | null }> {
  const staff = await getStaff();
  if (!canSchedule(staff.role) || input.panel.length === 0) return { slots: [], error: null };
  const supabase = await db();
  const { data, error } = await supabase.rpc("suggest_interview_slots", {
    p_panel: input.panel,
    p_duration_minutes: input.duration,
    p_location_id: input.locationId,
    p_need_screen: input.needScreen,
    p_from: input.from,
    p_days: input.days,
    p_exclude_interview: input.excludeInterview ?? null,
    p_limit: input.limit ?? 200,
  });
  if (error) return { slots: [], error: error.message };
  return { slots: (data as SuggestedSlot[]) ?? [], error: null };
}

// ---------------------------------------------------------------------------
// Scheduler home
// ---------------------------------------------------------------------------
export interface ConflictView extends Conflict {
  interview: Interview | null;
  other: Interview | null;
  fix: SuggestedSlot | null;
}

export interface SchedulerHome {
  setup: SchedulingSetup;
  day: string;
  today: string;
  dayInterviews: Interview[];
  queue: QueueRow[];
  conflicts: ConflictView[];
  load: { profile_id: string; name: string; count: number }[];
  /** The week the load covers: this week, or next week once this one's working days are over. */
  loadWeek: { monday: string; next: boolean };
  weeklyCap: number;
  mine: Interview[];
  stats: {
    today: number;
    f2f: number;
    virtual: number;
    toSchedule: number;
    withCandidate: number;
    noShowRate: number | null;
    selfBooked: number;
  };
}

export async function getSchedulerHome(day: string | null): Promise<SchedulerHome> {
  const staff = await getStaff();
  const supabase = await db();
  const setup = await getSchedulingSetup();
  const tz = setup.settings.timezone;
  const today = zonedParts(new Date(), tz).date;
  const theDay = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today;
  const dayStart = zonedToInstant(theDay, "00:00", tz)!;
  const dayEnd = zonedToInstant(addDays(theDay, 1), "00:00", tz)!;
  const monday = weekStart(today);
  const weekFrom = zonedToInstant(monday, "00:00", tz)!;
  const weekTo = zonedToInstant(addDays(monday, 7), "00:00", tz)!;
  const loadWeek = upcomingWorkWeek(today, setup.settings.work_days);
  const loadFrom = zonedToInstant(loadWeek.monday, "00:00", tz)!;
  const loadTo = zonedToInstant(addDays(loadWeek.monday, 7), "00:00", tz)!;
  const now = new Date().toISOString();
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const fortnight = new Date(Date.now() + 14 * 86_400_000).toISOString();

  const [dayRes, queueRes, conflictRes, weekRes, outcomeRes, mineRes] = await Promise.all([
    supabase
      .from("interviews")
      .select(INTERVIEW_SELECT)
      .in("status", ["scheduled", "completed", "no_show"])
      .gte("starts_at", dayStart)
      .lt("starts_at", dayEnd)
      .order("starts_at"),
    supabase.from("scheduling_queue").select("*").order("stage_entered_at").limit(300),
    supabase.from("interview_conflicts").select("*").order("starts_at").limit(50),
    supabase
      .from("interviews")
      .select("id, starts_at, booked_by_candidate, panel:interview_panelists(profile_id, person:profiles(full_name))")
      .in("status", ["scheduled", "completed"])
      .gte("starts_at", weekFrom)
      .lt("starts_at", loadTo),
    supabase.from("interviews").select("status").in("status", ["completed", "no_show"]).gte("starts_at", monthAgo).lt("starts_at", now),
    supabase
      .from("interview_panelists")
      .select("interview_id")
      .eq("profile_id", staff.id),
  ]);

  const dayInterviews = (check(dayRes, "interviews") as Row[]).map(toInterview);
  const queue = check(queueRes, "scheduling queue") as QueueRow[];
  const conflictRows = check(conflictRes, "conflicts") as Row[];
  const weekRows = check(weekRes, "this week's interviews") as Row[];
  const outcomes = check(outcomeRes, "outcomes") as Row[];
  const myIds = (check(mineRes, "my interviews") as Row[]).map((r) => r.interview_id as string);

  // Self-booked counts this calendar week; interviewer load covers the
  // upcoming work week, so on a weekend it shows next week's panels.
  const at = (w: Row) => new Date(w.starts_at as string).getTime();
  const inRange = (w: Row, from: string, to: string) => at(w) >= Date.parse(from) && at(w) < Date.parse(to);
  const load = new Map<string, { profile_id: string; name: string; count: number }>();
  let selfBooked = 0;
  for (const w of weekRows) {
    if (w.booked_by_candidate && inRange(w, weekFrom, weekTo)) selfBooked += 1;
    if (!inRange(w, loadFrom, loadTo)) continue;
    for (const p of (w.panel as Row[]) ?? []) {
      const id = p.profile_id as string;
      const name = (one(p.person)?.full_name as string) ?? "Former staff";
      const entry = load.get(id) ?? { profile_id: id, name, count: 0 };
      entry.count += 1;
      load.set(id, entry);
    }
  }

  // People named in conflicts, the interviews involved, and my upcoming ones.
  const involved = new Set<string>();
  for (const c of conflictRows) {
    involved.add(c.interview_id as string);
    if (c.other_interview_id) involved.add(c.other_interview_id as string);
  }
  const [involvedRes, mineFull, people] = await Promise.all([
    involved.size
      ? supabase.from("interviews").select(INTERVIEW_SELECT).in("id", [...involved])
      : Promise.resolve({ data: [], error: null }),
    myIds.length
      ? supabase
          .from("interviews")
          .select(INTERVIEW_SELECT)
          .in("id", myIds.slice(0, 500))
          .in("status", ["scheduled", "awaiting_candidate"])
          .or(`starts_at.is.null,and(starts_at.gte.${now},starts_at.lt.${fortnight})`)
          .order("starts_at", { nullsFirst: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    conflictRows.length
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", [...new Set(conflictRows.map((c) => c.profile_id as string))])
      : Promise.resolve({ data: [], error: null }),
  ]);
  const byId = new Map((check(involvedRes, "interviews") as Row[]).map((r) => [r.id as string, toInterview(r)]));
  const names = new Map((check(people, "people") as Row[]).map((p) => [p.id as string, p.full_name as string]));

  // A suggested fix for the first few conflicts: the next time the clashing
  // interview's required panel (and a room) is free.
  const conflicts: ConflictView[] = [];
  for (const [i, c] of conflictRows.entries()) {
    const view: ConflictView = {
      kind: c.kind as Conflict["kind"],
      interview_id: c.interview_id as string,
      other_interview_id: (c.other_interview_id as string) ?? null,
      profile_id: c.profile_id as string,
      person: names.get(c.profile_id as string) ?? "Someone",
      starts_at: c.starts_at as string,
      reason: (c.reason as string) ?? null,
      interview: byId.get(c.interview_id as string) ?? null,
      other: c.other_interview_id ? (byId.get(c.other_interview_id as string) ?? null) : null,
      fix: null,
    };
    const move = view.other ?? view.interview;
    if (i < 3 && move?.starts_at && canSchedule(staff.role)) {
      const required = move.panel.filter((p) => p.is_required).map((p) => p.profile_id);
      const { slots } = await suggestSlots({
        panel: required,
        duration: move.duration_minutes,
        locationId: move.mode === "f2f" ? move.location_id : null,
        needScreen: false,
        from: zonedParts(move.starts_at, tz).date,
        days: 5,
        excludeInterview: move.id,
        limit: 1,
      });
      view.fix = slots[0] ?? null;
    }
    conflicts.push(view);
  }

  const toSchedule = queue.filter((q) => q.queue_state === "to_schedule").length;
  const noShows = outcomes.filter((o) => o.status === "no_show").length;
  return {
    setup,
    day: theDay,
    today,
    dayInterviews,
    queue,
    conflicts,
    load: [...load.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    loadWeek,
    weeklyCap: setup.settings.max_per_interviewer_per_day * setup.settings.work_days.length,
    mine: (check(mineFull, "my interviews") as Row[]).map(toInterview),
    stats: {
      today: dayInterviews.filter((d) => d.status !== "no_show").length,
      f2f: dayInterviews.filter((d) => d.mode === "f2f").length,
      virtual: dayInterviews.filter((d) => d.mode === "virtual").length,
      toSchedule,
      withCandidate: queue.length - toSchedule,
      noShowRate: outcomes.length ? Math.round((noShows / outcomes.length) * 100) : null,
      selfBooked,
    },
  };
}

// ---------------------------------------------------------------------------
// Booking an interview
// ---------------------------------------------------------------------------
export interface BookingContext {
  setup: SchedulingSetup;
  application: {
    id: string;
    status: string;
    candidate_id: string;
    candidate_name: string;
    first_name: string;
    email: string;
    location_text: string | null;
    stage_id: string;
    stage_name: string;
    stage_category: string;
    stage_mode: InterviewMode | "either" | null;
    app_mode: InterviewMode | null;
    sla_due_at: string | null;
    job_id: string;
    job_title: string;
    job_status: JobStatus;
    requisition_code: string | null;
    hiring_manager_id: string | null;
    recruiter_id: string | null;
    job_location_ids: string[];
  };
  tat: { status: TatStatus; days_past_target: number | null; target_close_date: string | null } | null;
  open: Interview | null;
  staff: { id: string; name: string; role: StaffRole; job_title: string | null }[];
}

export async function getBookingContext(applicationId: string): Promise<BookingContext | null> {
  await getStaff();
  const supabase = await db();
  const appRes = await supabase
    .from("applications")
    .select(
      `id, status, candidate_id, current_stage_id, stage_entered_at, interview_mode,
       candidate:candidates(first_name, last_name, email, location_text),
       stage:pipeline_stages(id, name, category, interview_mode, sla_days),
       job:jobs(id, title, status, requisition_code, hiring_manager_id, recruiter_id,
                job_locations(location_id))`,
    )
    .eq("id", applicationId)
    .maybeSingle();
  const a = check(appRes, "application") as Row | null;
  if (!a) return null;
  const cand = one(a.candidate)!;
  const stage = one(a.stage)!;
  const job = one(a.job)!;

  const [setup, tatRes, openRes, staffRes] = await Promise.all([
    getSchedulingSetup(),
    supabase
      .from("requisition_tat")
      .select("tat_status, days_past_target, target_close_date")
      .eq("job_id", job.id as string)
      .maybeSingle(),
    supabase
      .from("interviews")
      .select(INTERVIEW_SELECT)
      .eq("application_id", applicationId)
      .eq("stage_id", a.current_stage_id as string)
      .in("status", ["awaiting_candidate", "scheduled"])
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.from("profiles").select("id, full_name, role, job_title").eq("is_active", true).order("full_name"),
  ]);
  const tat = check(tatRes, "TAT") as Row | null;
  const open = (check(openRes, "interviews") as Row[]).map(toInterview)[0] ?? null;
  const slaDays = stage.sla_days as number | null;
  return {
    setup,
    application: {
      id: a.id as string,
      status: a.status as string,
      candidate_id: a.candidate_id as string,
      candidate_name: `${cand.first_name} ${cand.last_name}`,
      first_name: cand.first_name as string,
      email: cand.email as string,
      location_text: (cand.location_text as string) ?? null,
      stage_id: stage.id as string,
      stage_name: stage.name as string,
      stage_category: stage.category as string,
      stage_mode: (stage.interview_mode as BookingContext["application"]["stage_mode"]) ?? null,
      app_mode: (a.interview_mode as InterviewMode) ?? null,
      sla_due_at: slaDays
        ? new Date(Date.parse(a.stage_entered_at as string) + slaDays * 86_400_000).toISOString()
        : null,
      job_id: job.id as string,
      job_title: job.title as string,
      job_status: job.status as JobStatus,
      requisition_code: (job.requisition_code as string) ?? null,
      hiring_manager_id: (job.hiring_manager_id as string) ?? null,
      recruiter_id: (job.recruiter_id as string) ?? null,
      job_location_ids: ((job.job_locations as Row[]) ?? []).map((l) => l.location_id as string),
    },
    tat: tat
      ? {
          status: tat.tat_status as TatStatus,
          days_past_target: (tat.days_past_target as number) ?? null,
          target_close_date: (tat.target_close_date as string) ?? null,
        }
      : null,
    open: open && (open.status === "awaiting_candidate" || (open.ends_at && open.ends_at > new Date().toISOString())) ? open : null,
    staff: (check(staffRes, "staff") as Row[]).map((p) => ({
      id: p.id as string,
      name: p.full_name as string,
      role: p.role as StaffRole,
      job_title: (p.job_title as string) ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// One interview
// ---------------------------------------------------------------------------
export async function getInterview(id: string): Promise<{ interview: Interview; conflicts: Conflict[] } | null> {
  await getStaff();
  const supabase = await db();
  const res = await supabase.from("interviews").select(INTERVIEW_SELECT).eq("id", id).maybeSingle();
  const row = check(res, "interview") as Row | null;
  if (!row) return null;
  const conflictsRes = await supabase
    .from("interview_conflicts")
    .select("*")
    .or(`interview_id.eq.${id},other_interview_id.eq.${id}`);
  const rows = check(conflictsRes, "conflicts") as Row[];
  const people = rows.length
    ? (check(
        await supabase.from("profiles").select("id, full_name").in("id", [...new Set(rows.map((r) => r.profile_id as string))]),
        "people",
      ) as Row[])
    : [];
  const names = new Map(people.map((p) => [p.id as string, p.full_name as string]));
  return {
    interview: toInterview(row),
    conflicts: rows.map((c) => ({
      kind: c.kind as Conflict["kind"],
      interview_id: c.interview_id as string,
      other_interview_id: (c.other_interview_id as string) ?? null,
      profile_id: c.profile_id as string,
      person: names.get(c.profile_id as string) ?? "Someone",
      starts_at: c.starts_at as string,
      reason: (c.reason as string) ?? null,
    })),
  };
}

/** Every interview for a candidate's applications, newest first. */
export async function listCandidateInterviews(candidateId: string): Promise<Interview[]> {
  await getStaff();
  const supabase = await db();
  const apps = check(
    await supabase.from("applications").select("id").eq("candidate_id", candidateId),
    "applications",
  ) as Row[];
  if (apps.length === 0) return [];
  const rows = check(
    await supabase
      .from("interviews")
      .select(INTERVIEW_SELECT)
      .in("application_id", apps.map((a) => a.id as string))
      .order("created_at", { ascending: false }),
    "interviews",
  ) as Row[];
  return rows.map(toInterview);
}

// ---------------------------------------------------------------------------
// Time away
// ---------------------------------------------------------------------------
export async function listTimeAway(): Promise<{ mine: TimeAway[]; team: TimeAway[]; staff: { id: string; name: string }[] }> {
  const staff = await getStaff();
  const supabase = await db();
  const [rows, people] = await Promise.all([
    supabase
      .from("staff_time_away")
      .select("id, profile_id, starts_at, ends_at, reason, person:profiles(full_name)")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(300),
    supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name"),
  ]);
  const all = (check(rows, "time away") as Row[]).map((r) => ({
    id: r.id as string,
    profile_id: r.profile_id as string,
    person: (one(r.person)?.full_name as string) ?? "",
    starts_at: r.starts_at as string,
    ends_at: r.ends_at as string,
    reason: (r.reason as string) ?? null,
  }));
  return {
    mine: all.filter((t) => t.profile_id === staff.id),
    team: all.filter((t) => t.profile_id !== staff.id),
    staff: (check(people, "staff") as Row[]).map((p) => ({ id: p.id as string, name: p.full_name as string })),
  };
}

// ---------------------------------------------------------------------------
// An interviewer's own home: their panels, what to wrap up, their time away
// ---------------------------------------------------------------------------
export interface MyInterviews {
  timeZone: string;
  today: string;
  /** Scheduled and not yet over, or waiting for the candidate to pick a time, next 2 weeks. */
  upcoming: Interview[];
  /** Over but still marked scheduled: the panel should mark them completed. */
  toWrapUp: Interview[];
  completedLast30: number;
  away: TimeAway[];
}

export async function getMyInterviews(): Promise<MyInterviews> {
  const staff = await getStaff();
  const supabase = await db();
  const setup = await getSchedulingSetup();
  const tz = setup.settings.timezone;
  const now = Date.now();
  const monthAgo = new Date(now - 30 * 86_400_000).toISOString();
  const fortnight = new Date(now + 14 * 86_400_000).toISOString();

  const [panelRes, awayRes] = await Promise.all([
    supabase.from("interview_panelists").select("interview_id").eq("profile_id", staff.id),
    supabase
      .from("staff_time_away")
      .select("id, profile_id, starts_at, ends_at, reason")
      .eq("profile_id", staff.id)
      .gte("ends_at", new Date(now).toISOString())
      .order("starts_at")
      .limit(20),
  ]);
  const ids = (check(panelRes, "your panels") as Row[]).map((r) => r.interview_id as string);
  const rows = ids.length
    ? (check(
        await supabase
          .from("interviews")
          .select(INTERVIEW_SELECT)
          .in("id", ids.slice(0, 500))
          .in("status", ["scheduled", "completed", "awaiting_candidate"])
          .or(`starts_at.is.null,and(starts_at.gte.${monthAgo},starts_at.lt.${fortnight})`)
          .order("starts_at", { nullsFirst: false }),
        "your interviews",
      ) as Row[])
    : [];
  const all = rows.map(toInterview);
  const over = (i: Interview) => Boolean(i.ends_at) && Date.parse(i.ends_at!) < now;
  return {
    timeZone: tz,
    today: zonedParts(new Date(now), tz).date,
    upcoming: all.filter((i) => i.status === "awaiting_candidate" || (i.status === "scheduled" && !over(i))),
    toWrapUp: all.filter((i) => i.status === "scheduled" && over(i)),
    completedLast30: all.filter((i) => i.status === "completed").length,
    away: (check(awayRes, "your time away") as Row[]).map((r) => ({
      id: r.id as string,
      profile_id: r.profile_id as string,
      person: staff.full_name,
      starts_at: r.starts_at as string,
      ends_at: r.ends_at as string,
      reason: (r.reason as string) ?? null,
    })),
  };
}
