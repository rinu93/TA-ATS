import Link from "next/link";
import { Suspense } from "react";

import { NavLinks, SideNav } from "@/components/ats/side-nav";
import { Skeleton } from "@/components/ats/ui";
import { UserMenu } from "@/components/ats/user-menu";
import { getStaff } from "@/lib/ats/auth";
import { getCompany } from "@/lib/careers/data";

/**
 * The signed-in ATS shell. The frame is static (prerendered); the user menu
 * and the person's chosen theme read the session, so they stream in behind
 * their own boundaries.
 */
export default async function AtsAppLayout({ children }: LayoutProps<"/ats">) {
  const company = await getCompany();
  return (
    <div className="flex flex-1 flex-col gap-4 p-3 md:flex-row md:p-5">
      <Suspense fallback={null}>
        <Wallpaper />
      </Suspense>
      <aside
        style={{ viewTransitionName: "ats-nav" }}
        className="glass flex shrink-0 items-center gap-4 rounded-2xl px-3 py-2 md:sticky md:top-5 md:h-[calc(100vh-2.5rem)] md:w-60 md:flex-col md:items-stretch md:px-3 md:py-5">
        <Link href="/ats" className="flex items-center gap-2.5 px-2 font-semibold">
          <span
            aria-hidden
            className="inline-flex size-8 items-center justify-center rounded-xl text-sm font-bold text-[#1a0d03]"
            style={{ background: "conic-gradient(from 200deg, #ff8a3d, #ffb36b, #4fd1c5, #ff8a3d)" }}
          >
            {company.name.slice(0, 1)}
          </span>
          <span className="leading-tight max-sm:hidden">
            {company.name}
            <span className="block text-[10px] font-semibold tracking-[0.22em] text-brand uppercase">Talent</span>
          </span>
        </Link>
        <nav aria-label="ATS" className="min-w-0 flex-1 overflow-x-auto max-md:[scrollbar-width:none] md:mt-6 md:flex-none md:overflow-visible">
          <Suspense fallback={<NavLinks />}>
            <SideNav />
          </Suspense>
        </nav>
        <div className="ml-auto shrink-0 md:mt-auto md:ml-0 md:border-t md:border-line md:pt-4">
          <Suspense fallback={<Skeleton className="h-9 w-40" />}>
            <UserMenu />
          </Suspense>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-1 py-2 md:px-4 md:py-3">
        {children}
      </main>
    </div>
  );
}

/** Marks the person's theme; globals.css switches tokens and photo with :has(). */
async function Wallpaper() {
  const staff = await getStaff();
  return <div aria-hidden className="ats-wallpaper hidden" data-theme={staff.theme} />;
}
