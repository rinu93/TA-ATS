import type { Metadata } from "next";
import Link from "next/link";

import {
  ActiveToggle,
  AddFieldForm,
  AddReasonForm,
  AddStageForm,
  StaffRow,
  StandardFieldsForm,
  StageRow,
} from "@/components/ats/settings-forms";
import { Badge, Card, cx, PageHeader, PageSkeleton, StageDot } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getSchedulingSetup } from "@/lib/ats/scheduler";
import { RoomForm, SchedulingRulesForm } from "@/components/ats/scheduler-client";
import { getSettings, type Settings } from "@/lib/ats/data";
import { ROLE_LABELS, type Staff } from "@/lib/ats/types";
import { STANDARD_FIELD_DEFAULTS } from "@/lib/careers/types";
import { PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Settings" };

const TABS = [
  { id: "pipelines", label: "Pipelines" },
  { id: "fields", label: "Custom fields" },
  { id: "forms", label: "Application forms" },
  { id: "reasons", label: "Rejection reasons" },
  { id: "team", label: "Team" },
  { id: "scheduling", label: "Scheduling" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function SettingsPage({ searchParams }: PageProps<"/ats/settings">) {
  return (
    <>
      <PageHeader title="Settings" description="How hiring works here: stages, fields, forms and who can do what." />
      <PageReveal fallback={<PageSkeleton />}>
        <SettingsContent searchParams={searchParams} />
      </PageReveal>
    </>
  );
}

async function SettingsContent({ searchParams }: Pick<PageProps<"/ats/settings">, "searchParams">) {
  const params = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === params.tab) ? (params.tab as Tab) : "pipelines";
  const [staff, settings] = await Promise.all([getStaff(), getSettings()]);
  const isAdmin = staff.role === "admin";
  return (
    <>
      <nav aria-label="Settings sections" className="mb-6 overflow-x-auto border-b border-line">
        <ul className="flex gap-1">
          {TABS.map((t) => (
            <li key={t.id}>
              <Link
                href={`/ats/settings?tab=${t.id}`}
                aria-current={tab === t.id ? "page" : undefined}
                className={cx(
                  "-mb-px block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                  tab === t.id ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {!isAdmin && (
        <p className="mb-4 rounded-lg bg-raised px-3 py-2 text-sm text-muted">
          You can view settings. Only admins can change them.
        </p>
      )}
      <div className="max-w-5xl">
        {tab === "pipelines" && <Pipelines settings={settings} isAdmin={isAdmin} />}
        {tab === "fields" && <Fields settings={settings} isAdmin={isAdmin} />}
        {tab === "forms" && <Forms settings={settings} isAdmin={isAdmin} />}
        {tab === "reasons" && <Reasons settings={settings} isAdmin={isAdmin} />}
        {tab === "team" && <Team settings={settings} me={staff} isAdmin={isAdmin} />}
        {tab === "scheduling" && <Scheduling isAdmin={isAdmin} />}
      </div>
    </>
  );
}

type Props = { settings: Settings; isAdmin: boolean };

function Pipelines({ settings, isAdmin }: Props) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Each job uses one pipeline. Every stage has a category, so reports work across pipelines. The SLA is how many
        days a candidate should wait in a stage; the dashboard flags anyone waiting longer.
      </p>
      {settings.pipelines.map((p) => (
        <Card
          key={p.id}
          title={
            <span className="flex items-center gap-2">
              {p.name} {p.is_default && <Badge>Default</Badge>}
            </span>
          }
          actions={<span className="text-xs text-muted">Used by {p.jobs} job{p.jobs === 1 ? "" : "s"}</span>}
        >
          {p.description && <p className="mb-2 text-sm text-muted">{p.description}</p>}
          {isAdmin ? (
            <>
              <ul className="divide-y divide-line">
                {p.stages.map((s, i) => (
                  <StageRow
                    key={s.id}
                    stage={s}
                    inUse={settings.stageUsage[s.id] ?? 0}
                    first={i <= 1}
                    last={i === p.stages.length - 1 || ["hired", "rejected"].includes(p.stages[i + 1]?.category)}
                  />
                ))}
              </ul>
              <AddStageForm pipelineId={p.id} />
            </>
          ) : (
            <ol className="flex flex-wrap gap-2">
              {p.stages.map((s) => (
                <li key={s.id} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm">
                  <StageDot color={s.color} /> {s.name}
                  {s.sla_days && <span className="text-xs text-muted">· {s.sla_days}d</span>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      ))}
    </div>
  );
}

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  date: "Date",
  boolean: "Yes / no",
  single_select: "Single choice",
  multi_select: "Multiple choice",
  url: "URL",
  email: "Email",
  phone: "Phone",
  file: "File",
};

function Fields({ settings, isAdmin }: Props) {
  const groups = ["candidate", "application", "job"] as const;
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Extra information to keep on candidates, applications or jobs. Application form questions can fill these in
        automatically. Turn a field off to stop using it without losing data already stored.
      </p>
      {groups.map((entity) => {
        const fields = settings.customFields.filter((f) => f.entity === entity);
        return (
          <Card key={entity} title={`${entity[0].toUpperCase()}${entity.slice(1)} fields`}>
            {fields.length === 0 ? (
              <p className="text-sm text-muted">None yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {fields.map((f) => (
                  <li key={f.id} className={cx("flex flex-wrap items-center gap-3 py-2.5", !f.is_active && "opacity-60")}>
                    <div className="min-w-48 flex-1">
                      <p className="text-sm font-medium">{f.label}</p>
                      <p className="text-xs text-muted">
                        <code>{f.key}</code> · {FIELD_TYPE_LABELS[f.field_type]}
                        {f.options.length > 0 && ` · ${f.options.map((o) => o.label).join(", ")}`}
                      </p>
                    </div>
                    {isAdmin ? (
                      <ActiveToggle table="custom_field_definitions" id={f.id} active={f.is_active} label={f.label} />
                    ) : (
                      !f.is_active && <Badge>Off</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
      {isAdmin && (
        <Card title="Add a field">
          <AddFieldForm />
        </Card>
      )}
    </div>
  );
}

function Forms({ settings, isAdmin }: Props) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        What candidates fill in on the careers site. Each job uses one form. Changes show on the careers site right away.
      </p>
      {settings.forms.map((f) => (
        <Card
          key={f.id}
          title={
            <span className="flex items-center gap-2">
              {f.name} {f.is_default && <Badge>Default</Badge>}
            </span>
          }
        >
          {f.description && <p className="mb-3 text-sm text-muted">{f.description}</p>}
          <h3 className="mb-2 text-sm font-semibold">Standard fields</h3>
          <StandardFieldsForm
            formId={f.id}
            config={{ ...STANDARD_FIELD_DEFAULTS, ...f.standard_fields }}
            disabled={!isAdmin}
          />
          <h3 className="mt-5 mb-2 text-sm font-semibold">Questions ({f.questions.length})</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {f.questions.map((q) => (
              <li key={q.id}>
                {q.label}{" "}
                <span className="text-xs text-muted">
                  · {FIELD_TYPE_LABELS[q.field_type]}
                  {q.is_required ? " · required" : ""}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted">
            Questions are managed in <code>data/content/ats.yaml</code> and validated by <code>ta-data</code>.
          </p>
        </Card>
      ))}
    </div>
  );
}

function Reasons({ settings, isAdmin }: Props) {
  const groups = [
    { by: "company", title: "We decided" },
    { by: "candidate", title: "Candidate decided" },
  ] as const;
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Recruiters pick one of these when rejecting someone. Turning a reason off hides it from the list but keeps it on
        past rejections.
      </p>
      {groups.map((g) => (
        <Card key={g.by} title={g.title}>
          <ul className="divide-y divide-line">
            {settings.reasons
              .filter((r) => r.rejected_by === g.by)
              .map((r) => (
                <li key={r.id} className={cx("flex items-center justify-between gap-3 py-2.5 text-sm", !r.is_active && "opacity-60")}>
                  {r.label}
                  {isAdmin ? (
                    <ActiveToggle table="rejection_reasons" id={r.id} active={r.is_active} label={r.label} />
                  ) : (
                    !r.is_active && <Badge>Off</Badge>
                  )}
                </li>
              ))}
          </ul>
        </Card>
      ))}
      {isAdmin && (
        <Card title="Add a reason">
          <AddReasonForm />
        </Card>
      )}
    </div>
  );
}

function Team({ settings, me, isAdmin }: Props & { me: Staff }) {
  return (
    <div className="space-y-6">
      <Card title={`Hiring team (${settings.staff.filter((s) => s.is_active).length} with access)`}>
        {isAdmin ? (
          <ul className="divide-y divide-line">
            {settings.staff.map((m) => (
              <StaffRow key={m.id} member={m} isSelf={m.id === me.id} />
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-line">
            {settings.staff
              .filter((m) => m.is_active)
              .map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    {m.full_name} <span className="text-xs text-muted">{m.email}</span>
                  </span>
                  <Badge>{ROLE_LABELS[m.role]}</Badge>
                </li>
              ))}
          </ul>
        )}
      </Card>
      <Card title="Roles">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Role name="Admin">Everything, including settings, the careers site content and the team.</Role>
          <Role name="Recruiter">Creates and publishes jobs, moves and rejects candidates.</Role>
          <Role name="Hiring manager">Sees jobs and candidates and adds notes.</Role>
          <Role name="Interviewer">Sees jobs and candidates and adds notes.</Role>
        </dl>
        <p className="mt-4 text-xs text-muted">
          To add someone, create their account in Supabase Auth (or invite them), then run{" "}
          <code>uv run ta-data grant-role --email name@company.com --role recruiter</code>. They then appear here.
        </p>
      </Card>
    </div>
  );
}

function Role({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium">{name}</dt>
      <dd className="text-muted">{children}</dd>
    </div>
  );
}

async function Scheduling({ isAdmin }: { isAdmin: boolean }) {
  const { settings, offices } = await getSchedulingSetup();
  const rooms = offices.flatMap((o) => o.rooms);
  return (
    <div className="space-y-6">
      <Card title="Scheduling rules">
        {isAdmin ? (
          <SchedulingRulesForm settings={settings} />
        ) : (
          <ul className="space-y-1 text-sm">
            <li>Working hours {settings.day_start}–{settings.day_end}, {settings.timezone}</li>
            <li>{settings.buffer_minutes} min buffer, at most {settings.max_per_interviewer_per_day} interviews per interviewer a day</li>
            <li>{settings.min_notice_hours}h notice; candidate links stay open {settings.self_schedule_hold_hours}h</li>
          </ul>
        )}
      </Card>
      <Card title="Interview rooms">
        {isAdmin ? (
          <div className="space-y-2">
            {rooms.map((r) => (
              <RoomForm key={r.id} offices={offices} room={r} />
            ))}
            <div className="border-t border-line pt-4">
              <p className="mb-2 text-sm font-medium">Add a room</p>
              <RoomForm offices={offices} />
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {offices.flatMap((o) =>
              o.rooms.map((r) => (
                <li key={r.id} className="flex justify-between py-2">
                  <span>{r.name} · {o.name}{r.floor ? `, ${r.floor}` : ""}</span>
                  <span className="text-muted">{r.seats} seats{r.has_screen ? " · screen" : ""}{r.is_active ? "" : " · not in use"}</span>
                </li>
              )),
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}
