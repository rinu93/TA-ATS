"use client";

import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import { Suspense, type ComponentProps } from "react";

type NavLinkProps = ComponentProps<typeof Link> & { href: string };

function ActiveNavLink({ href, ...props }: NavLinkProps) {
  const segments = useSelectedLayoutSegments();
  const section = `/${segments[0] ?? ""}`;
  const current = href === section ? (segments.length === 1 ? "page" : "location") : undefined;

  return <Link {...props} href={href} aria-current={current} />;
}

export function CareersNavLink({ className, ...props }: NavLinkProps) {
  const linkProps = { ...props, className: `careers-nav-link ${className ?? ""}` };

  return (
    <Suspense fallback={<Link {...linkProps} />}>
      <ActiveNavLink {...linkProps} />
    </Suspense>
  );
}
