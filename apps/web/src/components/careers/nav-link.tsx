"use client";

import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import type { ComponentProps } from "react";

export function CareersNavLink({ href, className, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const segments = useSelectedLayoutSegments();
  const section = `/${segments[0] ?? ""}`;
  const current = href === section ? (segments.length === 1 ? "page" : "location") : undefined;

  return <Link {...props} href={href} aria-current={current} className={`careers-nav-link ${className ?? ""}`} />;
}
