import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase client for the public careers site. Uses the anon / publishable
 * key only: everything it can do is governed by RLS and the careers_jobs
 * view + submit_application() function. Returns null when Supabase is not
 * configured, in which case the site runs on generated fixtures (demo mode).
 */
export function getPublicSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function isDemoMode(): boolean {
  return getPublicSupabase() === null;
}
