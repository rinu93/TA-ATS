"use server";

import { refresh } from "next/cache";

import { getPublicSupabase } from "@/lib/supabase/public-client";

/**
 * Candidate actions on a scheduling link. The token is the only credential;
 * book_self_schedule and request_other_times (migration 0800) check it and
 * every scheduling rule again.
 */

export type PublicResult = { ok: true; message?: string } | { ok: false; error: string };

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function str(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function friendly(error: { message: string; code?: string }): PublicResult {
  if (["22023", "P0002", "23514"].includes(error.code ?? "") && !error.message.startsWith("new row")) {
    return { ok: false, error: error.message.endsWith(".") ? error.message : `${error.message}.` };
  }
  if (error.code === "23P01") return { ok: false, error: "That time was just taken. Pick another." };
  console.error("Self-schedule action failed", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export async function bookSelfSchedule(_prev: PublicResult | null, form: FormData): Promise<PublicResult> {
  const token = str(form, "token");
  const startsAt = str(form, "starts_at");
  if (!TOKEN.test(token)) return { ok: false, error: "This scheduling link is not valid." };
  if (!ISO.test(startsAt)) return { ok: false, error: "Choose a time." };
  const supabase = getPublicSupabase();
  if (!supabase) return { ok: false, error: "Scheduling isn't available right now." };
  const { error } = await supabase.rpc("book_self_schedule", {
    p_token: token,
    p_starts_at: new Date(startsAt).toISOString(),
  });
  if (error) {
    refresh();
    return friendly(error);
  }
  refresh();
  return { ok: true };
}

export async function requestOtherTimes(_prev: PublicResult | null, form: FormData): Promise<PublicResult> {
  const token = str(form, "token");
  const message = str(form, "message").slice(0, 1000);
  if (!TOKEN.test(token)) return { ok: false, error: "This scheduling link is not valid." };
  if (!message) return { ok: false, error: "Tell us which days and times suit you." };
  const supabase = getPublicSupabase();
  if (!supabase) return { ok: false, error: "Scheduling isn't available right now." };
  const { error } = await supabase.rpc("request_other_times", { p_token: token, p_message: message });
  if (error) return friendly(error);
  refresh();
  return { ok: true, message: "Thanks. The recruiter will send you new times." };
}
