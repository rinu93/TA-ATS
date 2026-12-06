import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { supabaseEnv } from "@/lib/supabase/env";

/**
 * Runs before every /ats request: refreshes the Supabase session cookie and
 * sends signed-out visitors to the sign-in page. This is only the fast,
 * optimistic check; every ATS page and action checks the user and role again
 * on the server (lib/ats/auth.ts), and the database enforces RLS.
 */
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  const isLogin = request.nextUrl.pathname === "/ats/login";
  if (!env) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() verifies the JWT (and refreshes it when needed).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/ats/login";
    url.search = "";
    const next = request.nextUrl.pathname + request.nextUrl.search;
    if (next !== "/ats") url.searchParams.set("next", next);
    return redirectWithCookies(url, response);
  }
  if (signedIn && isLogin && !request.nextUrl.searchParams.has("error")) {
    const url = request.nextUrl.clone();
    url.pathname = "/ats";
    url.search = "";
    return redirectWithCookies(url, response);
  }
  return response;
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ["/ats", "/ats/:path*"],
};
