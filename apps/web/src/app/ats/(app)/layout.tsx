import Link from "next/link";
import { Suspense } from "react";

import { NavLinks, SideNav } from "@/components/ats/side-nav";
import { Skeleton } from "@/components/ats/ui";
import { UserMenu } from "@/components/ats/user-menu";
import { getCompany } from "@/lib/careers/data";

/**
 * The signed-in ATS shell. The frame is static (prerendered); the user menu
 * reads the session, so it streams in behind its own boundary.
 */
export default async function AtsAppLayout({ children }: LayoutProps<"/ats">) {
  const company = await getCompany();
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex shrink-0 items-center gap-4 border-b border-line bg-surface px-3 py-2 md:sticky md:top-0 md:h-screen md:w-60 md:flex-col md:items-stretch md:border-r md:border-b-0 md:px-3 md:py-4">
        <Link href="/ats" className="flex items-center gap-2 px-2 font-semibold">
          <span className="inline-flex size-7 items-center justify-center rounded-md bg-brand text-xs font-bold text-brand-foreground">
            {company.name.slice(0, 1)}
          </span>
          <span className="max-sm:hidden">{company.name} ATS</span>
        </Link>
        <nav aria-label="ATS" className="md:mt-6">
          <Suspense fallback={<NavLinks />}>
            <SideNav />
          </Suspense>
        </nav>
        <div className="ml-auto md:mt-auto md:ml-0 md:border-t md:border-line md:pt-4">
          <Suspense fallback={<Skeleton className="h-9 w-40" />}>
            <UserMenu />
          </Suspense>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
