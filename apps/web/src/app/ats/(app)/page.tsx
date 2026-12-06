import { AlarmClock, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getDashboard } from "@/lib/ats/data";
import { ago } from "@/lib/ats/format";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/ats/types";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ searchParams }: PageProps<"/ats">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Forbidden searchParams={searchParams} />
      <Dashboard />
    </Suspense>
  );
}

async function Forbidden({ searchParams }: Pick<PageProps<"/ats">, "searchParams">) {
  const { error } = await searchParams;
  if (error !== "forbidden") return null;
  return (
    <p role="alert" className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
      Your role can&apos;t open that page. Ask an admin if you need access.
    </p>
  );
}

async function Dashboard() {
  const [staff, data] = await Promise.all([getStaff(), getDashboard()]);
  const firstName = staff.full_name.split(" ")[0];
  const stats = [
    { label: "Open jobs", value: data.openJobs, href: "/ats/jobs" },
    { label: "Active candidates", value: data.active, href: "/ats/candidates" },
    { label: "New this week", value: data.newThisWeek, href: "/ats/candidates" },
    { label: "At offer stage", value: data.inOffer, href: "/ats/candidates" },
    { label: "Hired (30 days)", value: data.hiredThisMonth, href: "/ats/candidates" },
  ];
  return (
    <>
      <PageHeader title={`Hello, ${firstName}`} description="Here's where hiring stands today." />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-xl border border-line bg-surface p-4 hover:border-brand/60">
            <dt className="text-xs font-medium text-muted">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</dd>
          </Link>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card
          title={
            <span className="flex items-center gap-2">
              <AlarmClock aria-hidden className="size-4 text-warning" /> Waiting longer than the stage SLA
            </span>
          }
        >
          {data.overdue.length === 0 ? (
            <EmptyState title="Nothing overdue">Every candidate is within their stage&apos;s SLA.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.overdue.map((o) => (
                <li key={o.application_id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/ats/candidates/${o.candidate_id}`} className="font-medium hover:underline">
                      {o.name}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      {o.stage} · <Link href={`/ats/jobs/${o.job_id}`} className="hover:underline">{o.job}</Link>
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-warning tabular-nums">
                    {o.days}d (SLA {o.sla}d)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Recent activity"
          actions={
            <Link href="/ats/candidates" className="flex items-center gap-1 text-xs text-muted hover:text-ink">
              All candidates <ArrowRight aria-hidden className="size-3" />
            </Link>
          }
        >
          {data.recent.length === 0 ? (
            <EmptyState title="No activity yet">Applications from the careers site show up here.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <p className="min-w-0">
                    <Link href={`/ats/candidates/${e.candidate_id}`} className="font-medium hover:underline">
                      {e.name}
                    </Link>{" "}
                    <span className="text-muted">{e.is_new ? "applied" : describeEvent(e.status, e.to_stage)}</span>{" "}
                    <span className="text-muted">for</span> {e.job}
                    {e.moved_by && <span className="text-muted"> · by {e.moved_by}</span>}
                  </p>
                  <span className="shrink-0 text-xs text-muted">{ago(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function describeEvent(status: string | null, stage: string | null): string {
  if (status === "rejected" || status === "withdrawn" || status === "hired") {
    return `was marked ${APPLICATION_STATUS_LABELS[status as ApplicationStatus].toLowerCase()}`;
  }
  return stage ? `moved to ${stage}` : "was updated";
}
