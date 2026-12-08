import { AlarmClock, ArrowRight, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InterviewerHome } from "@/components/ats/interviewer-home";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { TatBadge, TatTrack, tatSummary } from "@/components/ats/tat";
import { getDashboard, listRequisitions, myPendingSignoffs } from "@/lib/ats/data";
import { getMyInterviews } from "@/lib/ats/scheduler";
import { ago } from "@/lib/ats/format";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/ats/types";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Scorecard" };

export default function DashboardPage({ searchParams }: PageProps<"/ats">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Forbidden searchParams={searchParams} />
      <Dashboard />
    </PageReveal>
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
  const staff = await getStaff();
  // Interviewers get their own home: their panels, not recruiting metrics.
  if (staff.role === "interviewer") {
    return <InterviewerHome me={staff.id} firstName={staff.full_name.split(" ")[0]} data={await getMyInterviews()} />;
  }
  const [data, reqs, signoffs] = await Promise.all([
    getDashboard(),
    listRequisitions(),
    myPendingSignoffs(),
  ]);
  const firstName = staff.full_name.split(" ")[0];
  const live = reqs.filter((r) => r.status !== "closed" && r.status !== "archived");
  const mine = live.filter((r) => r.recruiter_id === staff.id || r.hiring_manager_id === staff.id);
  const watch = (mine.length ? mine : live)
    .filter((r) => r.expected_tat_days)
    .sort((a, b) => b.days_elapsed / (b.expected_tat_days ?? 1) - a.days_elapsed / (a.expected_tat_days ?? 1))
    .slice(0, 5);
  const tracked = live.filter((r) => r.expected_tat_days && r.tat_status !== "awaiting_signoff");
  const onTrack = tracked.filter((r) => r.tat_status === "on_track").length;

  const stats = [
    { label: "Open reqs", value: String(data.openJobs), href: "/ats/requisitions" },
    {
      label: "Reqs on track",
      value: tracked.length ? `${Math.round((onTrack / tracked.length) * 100)}%` : "—",
      href: "/ats/requisitions",
    },
    { label: "Active candidates", value: String(data.active), href: "/ats/candidates" },
    { label: "New this week", value: String(data.newThisWeek), href: "/ats/candidates" },
    { label: "At offer", value: String(data.inOffer), href: "/ats/candidates" },
    { label: "Joined (30 days)", value: String(data.hiredThisMonth), href: "/ats/candidates" },
  ];

  // Next actions: every tip comes from data in the database. The tool points
  // at the work; the recruiter and hiring manager make the call.
  const actions: { key: string; tone: "danger" | "warning" | "accent"; text: React.ReactNode; href: string }[] = [];
  for (const s of signoffs) {
    actions.push({
      key: `s-${s.id}`,
      tone: "accent",
      text: <>Your sign-off is needed as <b>{s.label}</b> on {s.requisition_code ?? s.job}</>,
      href: `/ats/jobs/${s.job_id}/kickoff`,
    });
  }
  for (const r of live.filter((r) => r.tat_status === "delayed")) {
    actions.push({
      key: `d-${r.job_id}`,
      tone: "danger",
      text: <><b>{r.title}</b> is {r.days_past_target}d past its Expected TAT. Review the pipeline or reset the target with the HM.</>,
      href: `/ats/jobs/${r.job_id}`,
    });
  }
  for (const r of live.filter((r) => r.tat_status === "at_risk")) {
    actions.push({
      key: `r-${r.job_id}`,
      tone: "warning",
      text: <><b>{r.title}</b> has used {Math.round((r.days_elapsed / (r.expected_tat_days ?? 1)) * 100)}% of its TAT with {r.at_offer} at offer.</>,
      href: `/ats/jobs/${r.job_id}`,
    });
  }
  for (const r of live.filter((r) => !r.kickoff_held && r.status !== "on_hold")) {
    actions.push({
      key: `k-${r.job_id}`,
      tone: "accent",
      text: <>Hold the kick-off for <b>{r.title}</b> to agree must-haves and the Expected TAT.</>,
      href: `/ats/jobs/${r.job_id}/kickoff`,
    });
  }
  if (data.overdue.length) {
    actions.push({
      key: "overdue",
      tone: "warning",
      text: <><b>{data.overdue.length}</b> {data.overdue.length === 1 ? "candidate is" : "candidates are"} waiting longer than their stage SLA. Move them on or close them out.</>,
      href: "#overdue",
    });
  }

  return (
    <>
      <p className="text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">Recruiter scorecard</p>
      <PageHeader title={`Hello, ${firstName}`} description="Where hiring stands today, and what needs you next." />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="glass rounded-2xl p-4 hover:border-brand/60">
            <dt className="text-xs font-medium text-muted">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</dd>
          </Link>
        ))}
      </dl>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card
          title={
            <span className="flex items-center gap-2">
              <Sparkles aria-hidden className="size-4 text-brand" /> Next actions
            </span>
          }
        >
          {actions.length === 0 ? (
            <EmptyState title="You're all caught up">No sign-offs, delays or overdue candidates right now.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {actions.slice(0, 8).map((a) => (
                <li key={a.key}>
                  <Link href={a.href} className="flex items-start gap-3 py-2.5 text-sm hover:text-ink">
                    <span
                      aria-hidden
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${
                        a.tone === "danger" ? "bg-[var(--danger)]" : a.tone === "warning" ? "bg-[var(--warning)]" : "bg-[var(--accent)]"
                      }`}
                    />
                    <span className="min-w-0 flex-1">{a.text}</span>
                    <ArrowRight aria-hidden className="mt-1 size-3.5 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title={mine.length ? "Your reqs against TAT" : "Reqs against TAT"}
          actions={
            <Link href="/ats/requisitions" className="flex items-center gap-1 text-xs text-muted hover:text-ink">
              All reqs <ArrowRight aria-hidden className="size-3" />
            </Link>
          }
        >
          {watch.length === 0 ? (
            <EmptyState title="No reqs with an Expected TAT">Set one at the kick-off to track it here.</EmptyState>
          ) : (
            <ul className="space-y-4">
              {watch.map((r) => (
                <li key={r.job_id}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                    <Link href={`/ats/jobs/${r.job_id}`} transitionTypes={NAV_FORWARD} className="min-w-0 truncate font-medium hover:underline">
                      <span className="mr-2 font-mono text-[11px] text-brand">{r.requisition_code}</span>
                      {r.title}
                    </Link>
                    <TatBadge status={r.tat_status} />
                  </div>
                  <TatTrack req={r} />
                  <p className="text-xs text-muted">{tatSummary(r)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title={
            <span id="overdue" className="flex items-center gap-2">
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
                    <Link href={`/ats/candidates/${o.candidate_id}`} transitionTypes={NAV_FORWARD} className="font-medium hover:underline">
                      {o.name}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      {o.stage} · <Link href={`/ats/jobs/${o.job_id}`} transitionTypes={NAV_FORWARD} className="hover:underline">{o.job}</Link>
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
                    <Link href={`/ats/candidates/${e.candidate_id}`} transitionTypes={NAV_FORWARD} className="font-medium hover:underline">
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
