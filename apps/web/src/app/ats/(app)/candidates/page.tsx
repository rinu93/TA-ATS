import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ApplicationStatusBadge, EmptyState, inputClass, PageHeader, PageSkeleton, StageDot } from "@/components/ats/ui";
import { listCandidates } from "@/lib/ats/data";
import { ago } from "@/lib/ats/format";
import { NAV_FORWARD, PageReveal } from "@/components/transitions";

export const metadata: Metadata = { title: "Candidates" };

export default function CandidatesPage({ searchParams }: PageProps<"/ats/candidates">) {
  return (
    <>
      <PageHeader title="Candidates" description="Everyone who has applied, newest first." />
      <PageReveal fallback={<PageSkeleton />}>
        <Candidates searchParams={searchParams} />
      </PageReveal>
    </>
  );
}

async function Candidates({ searchParams }: Pick<PageProps<"/ats/candidates">, "searchParams">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const candidates = await listCandidates(q);
  return (
    <>
      <form role="search" className="relative mb-4 max-w-md">
        <Search aria-hidden className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted" />
        <label htmlFor="q" className="sr-only">
          Search candidates
        </label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Search by name or email" className={`${inputClass} pl-9`} />
      </form>
      {candidates.length === 0 ? (
        <EmptyState title={q ? `No candidates match “${q}”` : "No candidates yet"}>
          {q ? "Try a different name or email." : "Applications from the careers site will appear here."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Candidate</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Applications</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {candidates.map((c) => (
                <tr key={c.id} className="align-top hover:bg-raised">
                  <td className="px-4 py-3">
                    <Link href={`/ats/candidates/${c.id}`} transitionTypes={NAV_FORWARD} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                    <p className="text-xs text-muted">
                      {c.email}
                      {c.location && ` · ${c.location}`}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <ul className="space-y-1">
                      {c.applications.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-2">
                          <span>{a.job_title}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted">
                            <StageDot color={a.stage_color} /> {a.stage}
                          </span>
                          {a.status !== "active" && <ApplicationStatusBadge status={a.status} />}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">{ago(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {candidates.length === 100 && (
            <p className="border-t border-line px-4 py-2 text-xs text-muted">Showing the newest 100. Search to narrow down.</p>
          )}
        </div>
      )}
    </>
  );
}
