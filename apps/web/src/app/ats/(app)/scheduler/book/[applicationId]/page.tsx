import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Planner, type PanelPick } from "@/components/ats/scheduler-planner";
import { Badge, Card, PageHeader, PageSkeleton } from "@/components/ats/ui";
import { requireRole } from "@/lib/ats/auth";
import { getBookingContext, suggestSlots } from "@/lib/ats/scheduler";
import type { InterviewMode } from "@/lib/ats/types";
import { COMPANY } from "@/lib/scheduling/messages";
import { siteUrl } from "@/lib/site";
import { addDays, dayLabel, isoWeekdayOf, zonedParts } from "@/lib/scheduling/time";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Schedule interview" };

export default function BookPage({ params, searchParams }: PageProps<"/ats/scheduler/book/[applicationId]">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Book params={params} searchParams={searchParams} />
    </PageReveal>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DURATIONS = [30, 45, 60, 90, 120];

function param(v: string | string[] | undefined): string | null {
  return typeof v === "string" ? v : null;
}

function ids(v: string | null): string[] {
  return [...new Set((v ?? "").split(",").filter((x) => UUID.test(x)))];
}

async function Book({ params, searchParams }: PageProps<"/ats/scheduler/book/[applicationId]">) {
  const { applicationId } = await params;
  if (!UUID.test(applicationId)) notFound();
  await requireRole("admin", "recruiter", "scheduler");
  const [ctx, sp] = await Promise.all([getBookingContext(applicationId), searchParams]);
  if (!ctx) notFound();
  if (ctx.open) redirect(`/ats/scheduler/interviews/${ctx.open.id}`);
  const { setup, application: app } = ctx;
  const tz = setup.settings.timezone;

  // Mode: the URL, then the application, then the stage, then face to face.
  const urlMode = param(sp.mode);
  const mode: InterviewMode =
    urlMode === "f2f" || urlMode === "virtual"
      ? urlMode
      : (app.app_mode ?? (app.stage_mode === "virtual" ? "virtual" : "f2f"));
  const durParam = Number(param(sp.dur));
  const duration = DURATIONS.includes(durParam) ? durParam : app.stage_category === "screening" ? 30 : 60;
  const withRooms = setup.offices.filter((o) => o.rooms.some((r) => r.is_active));
  const hq = withRooms.find((o) => o.is_headquarters) ?? withRooms[0] ?? null;
  const jobOffice = withRooms.find((o) => app.job_location_ids.includes(o.id));
  const locationId =
    mode === "f2f" ? (withRooms.find((o) => o.id === param(sp.loc))?.id ?? jobOffice?.id ?? hq?.id ?? null) : null;
  const needScreen = mode === "f2f" && param(sp.screen) === "1";

  const today = zonedParts(new Date(), tz).date;
  let from = param(sp.from);
  if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from) || from < today) from = today;
  // Start the week on a working day.
  for (let i = 0; i < 7 && !setup.settings.work_days.includes(isoWeekdayOf(from)); i++) from = addDays(from, 1);

  const known = new Set(ctx.staff.map((s) => s.id));
  const explicit = sp.panel !== undefined || sp.opt !== undefined;
  const required = explicit
    ? ids(param(sp.panel))
    : [...new Set([app.hiring_manager_id, app.recruiter_id].filter((x): x is string => !!x))];
  const optional = ids(param(sp.opt)).filter((x) => !required.includes(x));
  const panel: PanelPick[] = [
    ...required.filter((x) => known.has(x)).map((id) => ({ profile_id: id, is_required: true, focus: "" })),
    ...optional.filter((x) => known.has(x)).map((id) => ({ profile_id: id, is_required: false, focus: "" })),
  ];

  const { slots, error } = await suggestSlots({
    panel: panel.filter((p) => p.is_required).map((p) => p.profile_id),
    duration,
    locationId,
    needScreen,
    from,
    days: 7,
  });

  return (
    <>
      <PageHeader
        back={{ href: `/ats/candidates/${app.candidate_id}`, label: app.candidate_name }}
        title={`Schedule ${app.stage_name}`}
        description={
          <>
            {app.candidate_name} · {app.job_title}
            {app.requisition_code ? ` · ${app.requisition_code}` : ""}
            {app.location_text ? ` · based in ${app.location_text}` : ""}
          </>
        }
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {ctx.tat && (
              <Badge
                className={
                  ctx.tat.status === "delayed"
                    ? "bg-danger-soft text-danger"
                    : ctx.tat.status === "at_risk"
                      ? "bg-warning-soft text-warning"
                      : "bg-success-soft text-success"
                }
              >
                TAT {ctx.tat.status === "delayed" ? `delayed ${ctx.tat.days_past_target ?? ""}d` : ctx.tat.status.replace("_", " ")}
              </Badge>
            )}
            {app.sla_due_at && (
              <Badge className="bg-raised text-muted">Stage due {dayLabel(zonedParts(app.sla_due_at, tz).date)}</Badge>
            )}
          </span>
        }
      />
      <ol className="mb-6 flex flex-wrap gap-2 text-xs" aria-label="Steps">
        {["Details", "Pick a slot", "Review & send"].map((s, i) => (
          <li key={s} className="flex items-center gap-2 rounded-full bg-raised px-3 py-1">
            <span className="flex size-5 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-brand-foreground">
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>
      {app.status !== "active" ? (
        <Card>
          <p className="text-sm text-muted">This application is no longer active, so there is nothing to schedule.</p>
        </Card>
      ) : (
        <Planner
          kind="book"
          applicationId={app.id}
          company={COMPANY}
          candidate={{ name: app.candidate_name, first_name: app.first_name, url: `${siteUrl()}/ats/candidates/${app.candidate_id}` }}
          jobTitle={app.job_title}
          stageName={app.stage_name}
          settings={setup.settings}
          offices={setup.offices}
          staff={ctx.staff}
          params={{ mode, duration, locationId, needScreen, from, panel }}
          slots={slots}
          suggestError={error}
        />
      )}
    </>
  );
}
