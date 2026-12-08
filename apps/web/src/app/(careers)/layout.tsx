import { Suspense } from "react";

import { CareersNavigationMotion } from "@/components/careers/navigation-motion";
import { SiteFooter } from "@/components/careers/site-footer";
import { SiteHeader } from "@/components/careers/site-header";
import { getCompany } from "@/lib/careers/data";

/** Public careers site chrome. The ATS (/ats) has its own layout. */
export default async function CareersLayout({ children }: LayoutProps<"/">) {
  const company = await getCompany();
  return (
    <>
      {/* Soft gold and blue glows behind every page, so the glass has depth. */}
      <div aria-hidden className="careers-ambient pointer-events-none fixed inset-0 -z-10" />
      <SiteHeader company={company} />
      <main id="main" className="flex-1 overflow-x-clip">
        <Suspense fallback={null}>
          <CareersNavigationMotion />
        </Suspense>
        {children}
      </main>
      <SiteFooter company={company} />
    </>
  );
}
