import { LogOut, Palette } from "lucide-react";
import Link from "next/link";

import { signOut } from "@/lib/ats/actions";
import { getStaff } from "@/lib/ats/auth";
import { ROLE_LABELS } from "@/lib/ats/types";

import { Initials } from "./ui";

export async function UserMenu() {
  const staff = await getStaff();
  return (
    <div className="flex items-center gap-3">
      <Initials name={staff.full_name} />
      <div className="min-w-0 max-md:hidden">
        <p className="truncate text-sm font-medium">{staff.full_name}</p>
        <p className="truncate text-xs text-muted">{ROLE_LABELS[staff.role]}</p>
      </div>
      <Link
        href="/ats/appearance"
        className="ml-auto rounded-lg p-2 text-muted hover:bg-raised hover:text-ink"
        title="Theme"
      >
        <Palette aria-hidden className="size-4" />
        <span className="sr-only">Choose your theme</span>
      </Link>
      <form action={signOut}>
        <button type="submit" className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" title="Sign out">
          <LogOut aria-hidden className="size-4" />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
