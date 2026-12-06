import Link from "next/link";

import { Container } from "@/components/careers/primitives";
import { SiteFooter } from "@/components/careers/site-footer";
import { SiteHeader } from "@/components/careers/site-header";
import { getCompany } from "@/lib/careers/data";

// Unknown URLs render outside the (careers) layout, so bring its chrome here.
export default async function NotFound() {
  const company = await getCompany();
  return (
    <>
      <SiteHeader company={company} />
      <main id="main" className="flex-1">
        <NotFoundBody />
      </main>
      <SiteFooter company={company} />
    </>
  );
}

export function NotFoundBody() {
  return (
    <Container className="py-28 text-center">
      <p className="text-sm font-semibold tracking-wide text-brand-strong uppercase">404</p>
      <h1 className="font-heading mt-3 text-4xl font-semibold">We couldn&apos;t find that page</h1>
      <p className="mt-4 text-muted">The role may have been filled or the link may be out of date.</p>
      <Link
        href="/jobs"
        className="mt-8 inline-block rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground"
      >
        See open roles
      </Link>
    </Container>
  );
}
