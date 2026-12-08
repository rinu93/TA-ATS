import type { Metadata } from "next";

import { ThemePicker } from "@/components/ats/theme-picker";
import { PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Theme" };

export default function AppearancePage() {
  return (
    <>
      <PageHeader
        title="Your theme"
        description="Pick the trip you want behind your work. Only you see your choice."
      />
      <PageReveal fallback={<PageSkeleton />}>
        <Picker />
      </PageReveal>
    </>
  );
}

async function Picker() {
  const staff = await getStaff();
  return <ThemePicker current={staff.theme} />;
}
