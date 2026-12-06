import "server-only";

import { getPublicSupabase } from "@/lib/supabase/public-client";

/** What a candidate sees on their scheduling link (get_self_schedule in migration 0800). */
export interface SelfSchedule {
  status: "awaiting_candidate" | "scheduled" | "completed" | "cancelled" | "no_show";
  expired: boolean;
  expires_at: string | null;
  can_change: boolean;
  candidate_first_name: string;
  job_title: string;
  stage_name: string | null;
  stages: string[];
  stage_position: number;
  mode: "f2f" | "virtual";
  duration_minutes: number;
  starts_at: string | null;
  ends_at: string | null;
  timezone: string;
  meeting_url: string | null;
  candidate_note: string | null;
  location: { name: string; city: string | null; address: string | null } | null;
  room: { name: string; floor: string | null } | null;
  panel: { name: string; title: string | null; focus: string | null }[];
  slots: string[];
}

export const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Request-time read; never cached, the slots change as people book. */
export async function getSelfSchedule(token: string): Promise<SelfSchedule | null> {
  if (!TOKEN.test(token)) return null;
  const supabase = getPublicSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_self_schedule", { p_token: token });
  if (error) {
    console.error("get_self_schedule failed", error);
    return null;
  }
  const s = data as SelfSchedule | null;
  return s ? { ...s, stages: s.stages ?? [], panel: s.panel ?? [], slots: s.slots ?? [] } : null;
}
