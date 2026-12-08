"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { NAV_LINKS } from "@/lib/site";

import { CareersNavLink } from "./nav-link";

export function MobileNav({ ctaLabel }: { ctaLabel: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="mobile-nav"
        className="rounded-md p-2 text-ink hover:bg-brand-soft"
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
      </button>
      {open ? (
        <nav
          id="mobile-nav"
          aria-label="Main"
          className="absolute inset-x-0 top-16 border-b border-line bg-paper px-5 pb-5 shadow-sm"
        >
          <ul className="flex flex-col py-2">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <CareersNavLink
                  href={link.href}
                  onClick={close}
                  className="block rounded-md px-3 py-3 text-base font-medium hover:bg-brand-soft"
                >
                  {link.label}
                </CareersNavLink>
              </li>
            ))}
          </ul>
          <Link
            href="/jobs"
            onClick={close}
            className="block rounded-full bg-brand px-4 py-3 text-center font-semibold text-brand-foreground"
          >
            {ctaLabel}
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
