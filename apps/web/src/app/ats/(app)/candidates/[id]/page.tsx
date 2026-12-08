import { FileText, Link as LinkIcon, UserRound, Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApplicationActions, DeleteNoteButton, NoteForm } from "@/components/ats/application-actions";
import { ApplicationStatusBadge, buttonClass, Card, Initials, PageSkeleton, StageDot } from "@/components/ats/ui";
import { getStaff } from "@/lib/ats/auth";
import { getCandidate, getSettings, resumeUrl } from "@/lib/ats/data";
import { listCandidateInterviews } from "@/lib/ats/scheduler";
import { InterviewStatusBadge, ModeBadge } from "@/components/ats/scheduler-ui";
import { slotLabel } from "@/lib/scheduling/time";
import { ago, daysSince, displayValue, formatDate, formatDateTime } from "@/lib/ats/format";
import { APPLICATION_STATUS_LABELS, canEditHiring, canSchedule, type Interview, type ApplicationDetail, type HistoryEvent } from "@/lib/ats/types";
import { NAV_BACK, NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Candidate" };

export default function CandidatePage({ params }: PageProps<"/ats/candidates/[id]">) {
  return (
    <PageReveal fallback={<PageSkeleton />}>
      <Candidate params={params} />
    </PageReveal>
  );
}

async function Candidate({ params }: Pick<PageProps<"/ats/candidates/[id]">, "params">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [staff, candidate] = await Promise.all([getStaff(), getCandidate(id)]);
  if (!candidate) notFound();
  const canEdit = canEditHiring(staff.role);
  const [resume, settings, interviews] = await Promise.all([
    resumeUrl(candidate.resume_path),
    getSettings(),
    listCandidateInterviews(candidate.id),
  ]);
  const name = `${candidate.first_name} ${candidate.last_name}`;
  const customFields = Object.entries(candidate.custom_fields);
  const fieldLabels = Object.fromEntries(settings.customFields.map((f) => [f.key, f.label]));
  const reasons = settings.reasons.filter((r) => r.is_active);

  return (
    <>
      <Link href="/ats/candidates" transitionTypes={NAV_BACK} className="mb-2 inline-block text-sm text-muted hover:text-ink">
        ← Candidates
      </Link>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4">
          <Card>
            <div className="flex items-center gap-3">
              <Initials name={name} className="size-12 text-base" />
              <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold">{name}</h1>
                <p className="text-xs text-muted">Added {formatDate(candidate.created_at)}</p>
              </div>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              <Contact icon={Mail} href={`mailto:${candidate.email}`}>{candidate.email}</Contact>
              {candidate.phone && <Contact icon={Phone} href={`tel:${candidate.phone.replace(/\s/g, "")}`}>{candidate.phone}</Contact>}
              {candidate.location_text && <Contact icon={MapPin}>{candidate.location_text}</Contact>}
              {candidate.linkedin_url && <Contact icon={UserRound} href={candidate.linkedin_url} external>LinkedIn profile</Contact>}
              {candidate.portfolio_url && <Contact icon={LinkIcon} href={candidate.portfolio_url} external>Portfolio</Contact>}
            </ul>
            {resume ? (
              <a href={resume} target="_blank" rel="noopener noreferrer" className={`${buttonClass.secondary} mt-4 w-full`}>
                <FileText aria-hidden className="size-4" /> Open resume
              </a>
            ) : (
              <p className="mt-4 text-xs text-muted">No resume on file.</p>
            )}
          </Card>
          <Card title="Candidate details">
            <dl className="space-y-2 text-sm">
              <Detail label="Source">{displayValue(candidate.source)}</Detail>
              <Detail label="Consent">{candidate.consent_given_at ? `Given ${formatDate(candidate.consent_given_at)}` : "—"}</Detail>
              {customFields.map(([key, value]) => (
                <Detail key={key} label={fieldLabels[key] ?? key}>{displayValue(value)}</Detail>
              ))}
              {candidate.tags.length > 0 && <Detail label="Tags">{candidate.tags.join(", ")}</Detail>}
            </dl>
          </Card>
        </aside>

        <div className="min-w-0 space-y-6">
          {candidate.applications.map((app) => (
            <ApplicationCard
              key={app.id}
              app={app}
              candidateName={name}
              canEdit={canEdit}
              staffId={staff.id}
              isAdmin={staff.role === "admin"}
              canBook={canSchedule(staff.role)}
              interviews={interviews.filter((i) => i.application_id === app.id)}
              stages={settings.pipelines.find((p) => p.id === app.job.pipeline_id)?.stages ?? []}
              reasons={reasons}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function ApplicationCard({
  app,
  candidateName,
  canEdit,
  staffId,
  isAdmin,
  canBook,
  interviews,
  stages,
  reasons,
}: {
  app: ApplicationDetail;
  canBook: boolean;
  interviews: Interview[];
  candidateName: string;
  canEdit: boolean;
  staffId: string;
  isAdmin: boolean;
  stages: import("@/lib/ats/types").Stage[];
  reasons: import("@/lib/ats/types").RejectionReason[];
}) {
  const answers = Object.entries(app.answers);
  return (
    <section className="rounded-xl border border-line bg-surface" aria-labelledby={`app-${app.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
        <div>
          <h2 id={`app-${app.id}`} className="text-lg font-semibold">
            <Link href={`/ats/jobs/${app.job.id}`} transitionTypes={NAV_FORWARD} className="hover:underline">{app.job.title}</Link>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="flex items-center gap-1.5 text-ink">
              <StageDot color={app.stage?.color ?? null} /> {app.stage?.name}
            </span>
            {app.status !== "active" && <ApplicationStatusBadge status={app.status} />}
            {app.rejection_reason && <span className="text-danger">{app.rejection_reason}</span>}
            <span>· {daysSince(app.stage_entered_at)}d in stage · applied {formatDate(app.applied_at)}</span>
            {app.source && <span>· via {displayValue(app.source)}</span>}
          </p>
          <Interviews app={app} canBook={canBook} interviews={interviews} />
        </div>
        {canEdit && (
          <ApplicationActions
            applicationId={app.id}
            candidateName={candidateName}
            status={app.status}
            stageId={app.stage?.id ?? null}
            stages={stages}
            reasons={reasons}
          />
        )}
      </header>

      <div className="grid gap-6 p-4 xl:grid-cols-2">
        <div className="space-y-6">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Application answers</h3>
            {answers.length === 0 && !app.cover_letter ? (
              <p className="text-sm text-muted">No answers.</p>
            ) : (
              <dl className="space-y-3 text-sm">
                {answers.map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-xs text-muted">{app.question_labels[key] ?? key}</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap">{displayValue(value)}</dd>
                  </div>
                ))}
                {app.cover_letter && (
                  <div>
                    <dt className="text-xs text-muted">Cover letter</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap">{app.cover_letter}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">History</h3>
            <ol className="relative space-y-3 border-l border-line pl-4 text-sm">
              {app.history.map((e) => (
                <li key={e.id}>
                  <span aria-hidden className="absolute -left-[4.5px] mt-1.5 size-2 rounded-full bg-line" />
                  <p>{describe(e)}</p>
                  <p className="text-xs text-muted">
                    {formatDateTime(e.created_at)}
                    {e.moved_by && ` · ${e.moved_by}`}
                  </p>
                  {e.note && <p className="mt-1 rounded-md bg-raised px-2 py-1 text-xs whitespace-pre-wrap">{e.note}</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Notes ({app.notes.length})</h3>
          <NoteForm applicationId={app.id} />
          <ul className="mt-4 space-y-3">
            {app.notes.map((n) => (
              <li key={n.id} className="rounded-lg border border-line bg-paper p-3 text-sm">
                <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    <span className="font-medium text-ink">{n.author ?? "System"}</span> · {ago(n.created_at)}
                  </span>
                  {(n.author_id === staffId || isAdmin) && <DeleteNoteButton noteId={n.id} />}
                </div>
                <p className="whitespace-pre-wrap">{n.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function describe(e: HistoryEvent): string {
  if (!e.from_stage && e.status === "active") return "Applied";
  if (e.status === "rejected" && e.from_stage === e.to_stage) {
    return `Rejected at ${e.to_stage}${e.rejection_reason ? `: ${e.rejection_reason}` : ""}`;
  }
  if (e.status === "active" && e.from_stage === e.to_stage) return `Reopened at ${e.to_stage}`;
  if (e.from_stage !== e.to_stage) {
    const base = `Moved from ${e.from_stage ?? "—"} to ${e.to_stage ?? "—"}`;
    return e.status === "hired" ? `${base} (hired)` : base;
  }
  return e.status ? APPLICATION_STATUS_LABELS[e.status] : "Updated";
}

function Contact({
  icon: Icon,
  href,
  external,
  children,
}: {
  icon: typeof Mail;
  href?: string;
  external?: boolean;
  children: React.ReactNode;
}) {
  const content = (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted" />
      <span className="truncate">{children}</span>
    </>
  );
  return (
    <li>
      {href ? (
        <a
          href={href}
          className="flex items-center gap-2 hover:underline"
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {content}
        </a>
      ) : (
        <span className="flex items-center gap-2">{content}</span>
      )}
    </li>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

const SCHEDULABLE = new Set(["screening", "interview", "assessment"]);

function Interviews({ app, canBook, interviews }: { app: ApplicationDetail; canBook: boolean; interviews: Interview[] }) {
  const open = interviews.find(
    (i) => i.status === "awaiting_candidate" || (i.status === "scheduled" && (i.ends_at ?? "") > new Date().toISOString()),
  );
  const bookable = canBook && app.status === "active" && !!app.stage && SCHEDULABLE.has(app.stage.category) && !open;
  if (interviews.length === 0 && !bookable) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      {interviews.slice(0, 4).map((i) => (
        <Link
          key={i.id}
          href={`/ats/scheduler/interviews/${i.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2 py-1 hover:border-brand"
        >
          <span className="font-medium">{i.stage_name}</span>
          <span className="text-muted">{i.starts_at ? slotLabel(i.starts_at, "Asia/Kolkata") : "time not set"}</span>
          <ModeBadge mode={i.mode} />
          <InterviewStatusBadge status={i.status} />
        </Link>
      ))}
      {bookable && (
        <Link href={`/ats/scheduler/book/${app.id}`} className={buttonClass.secondary}>
          Schedule {app.stage!.name}
        </Link>
      )}
    </div>
  );
}
