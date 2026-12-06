import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { createServerSupabase } from "@/lib/supabase/server";

import { DEFAULT_THEME, isTheme, type Staff, type StaffRole } from "./types";

/**
 * The Data Access Layer's entry point: the signed-in staff member, checked
 * against Supabase Auth and their profile. Redirects to sign-in when there is
 * no session or no active profile. Deduplicated per request.
 */
export const getStaff = cache(async (): Promise<Staff> => {
  const supabase = await createServerSupabase();
  if (!supabase) redirect("/ats/login?error=not-configured");

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/ats/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, job_title, role, is_active, theme")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) redirect("/ats/login?error=no-access");

  return {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    job_title: profile.job_title,
    role: profile.role,
    theme: isTheme(profile.theme) ? profile.theme : DEFAULT_THEME,
  } as Staff;
});

/** For pages and actions limited to some roles. */
export async function requireRole(...roles: StaffRole[]): Promise<Staff> {
  const staff = await getStaff();
  if (!roles.includes(staff.role)) redirect("/ats?error=forbidden");
  return staff;
}

/** A Supabase client for the current request; only call after getStaff(). */
export async function db() {
  const supabase = await createServerSupabase();
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
