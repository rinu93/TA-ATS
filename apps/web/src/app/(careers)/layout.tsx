import { SiteFooter } from "@/components/careers/site-footer";
import { SiteHeader } from "@/components/careers/site-header";
import { getCompany } from "@/lib/careers/data";

/** Public careers site chrome. The ATS (/ats) has its own layout. */
export default async function CareersLayout({ children }: LayoutProps<"/">) {
  const company = await getCompany();
  return (
    <>
      <SiteHeader company={company} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter company={company} />
    </>
  );
}
