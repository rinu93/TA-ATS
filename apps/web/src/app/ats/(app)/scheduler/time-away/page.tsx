import type { Metadata } from "next";

import { RemoveTimeAwayButton, TimeAwayForm } from "@/components/ats/scheduler-client";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getSchedulingSetup, listTimeAway } from "@/lib/ats/scheduler";
import { canSchedule, type TimeAway } from "@/lib/ats/types";
import { slotLabel, zonedParts } from "@/lib/scheduling/time";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Time away" };

export default function TimeAwayPage() {
  return (
    <>
      <PageHeader
        back={{ href: "/ats/scheduler", label: "Scheduler" }}
        title="Time away"
        description="Leave, travel or focus time. Slot suggestions skip it, and booked interviews that overlap show as clashes."
      />
      <PageReveal fallback={<PageSkeleton />}>
        <TimeAwayContent />
      </PageReveal>
    </>
  );
}

async function TimeAwayContent() {
  const [staff, away, setup] = await Promise.all([getStaff(), listTimeAway(), getSchedulingSetup()]);
  const tz = setup.settings.timezone;
  const manager = canSchedule(staff.role);
  const today = zonedParts(new Date(), tz).date;
  return (
    <div className="grid gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
      <Card title="Add time away" className="self-start">
        <TimeAwayForm people={manager ? away.staff : null} me={staff.id} today={today} />
      </Card>
      <div className="space-y-6">
        <Card title="Yours">
          <AwayList rows={away.mine} tz={tz} canRemove={() => true} />
        </Card>
        <Card title="The team">
          <AwayList rows={away.team} tz={tz} canRemove={() => manager} showPerson />
        </Card>
      </div>
    </div>
  );
}

function AwayList({
  rows,
  tz,
  canRemove,
  showPerson,
}: {
  rows: TimeAway[];
  tz: string;
  canRemove: (t: TimeAway) => boolean;
  showPerson?: boolean;
}) {
  if (rows.length === 0) return <EmptyState title="Nothing coming up" />;
  return (
    <ul className="divide-y divide-line text-sm">
      {rows.map((t) => (
        <li key={t.id} className="flex items-center gap-3 py-2">
          <span className="min-w-0 flex-1">
            {showPerson && <span className="block font-medium">{t.person}</span>}
            <span className="block">
              {slotLabel(t.starts_at, tz)} → {slotLabel(t.ends_at, tz)}
            </span>
            {t.reason && <span className="block text-xs text-muted">{t.reason}</span>}
          </span>
          {canRemove(t) && <RemoveTimeAwayButton id={t.id} />}
        </li>
      ))}
    </ul>
  );
}
