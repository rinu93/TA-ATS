import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/components/ats/login-form";
import { getCompany } from "@/lib/careers/data";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  "no-access": "Your account doesn't have access to the ATS. Ask an admin to add you.",
  "not-configured": "Sign-in needs Supabase. Set the Supabase variables in .env.local.",
};

export default async function LoginPage({ searchParams }: PageProps<"/ats/login">) {
  const company = await getCompany();
  return (
    <main id="main" className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <p className="text-sm font-medium text-muted">{company.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Sign in to the ATS</h1>
        <p className="mt-2 text-sm text-muted">For the hiring team. Candidates can apply on the careers site.</p>
        <Suspense fallback={<LoginForm next="/ats" notice={null} />}>
          <LoginFormWithParams searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginFormWithParams({ searchParams }: Pick<PageProps<"/ats/login">, "searchParams">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/ats";
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? null) : null;
  return <LoginForm next={next} notice={error} />;
}
