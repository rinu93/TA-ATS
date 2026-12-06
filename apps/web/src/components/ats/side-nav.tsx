"use client";

import { BriefcaseBusiness, CalendarClock, ClipboardCheck, LayoutDashboard, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cx } from "./ui";

export const ATS_NAV = [
  { href: "/ats", label: "Scorecard", icon: LayoutDashboard },
  { href: "/ats/requisitions", label: "Requisitions", icon: ClipboardCheck },
  { href: "/ats/jobs", label: "Jobs", icon: BriefcaseBusiness },
  { href: "/ats/candidates", label: "Candidates", icon: Users },
  { href: "/ats/scheduler", label: "Scheduler", icon: CalendarClock },
  { href: "/ats/settings", label: "Settings", icon: Settings },
] as const;

export function SideNav() {
  const pathname = usePathname();
  return <NavLinks isActive={(href) => (href === "/ats" ? pathname === "/ats" : pathname.startsWith(href))} />;
}

export function NavLinks({ isActive = () => false }: { isActive?: (href: string) => boolean }) {
  return (
    <ul className="flex gap-1 md:flex-col">
      {ATS_NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium",
                active
                  ? "bg-brand-soft text-ink ring-1 ring-brand/40"
                  : "text-muted hover:bg-raised hover:text-ink",
              )}
            >
              <Icon aria-hidden className="size-4" />
              <span className="max-sm:sr-only">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
