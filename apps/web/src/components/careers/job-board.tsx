"use client";

import { ChevronDown, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import { EMPLOYMENT_TYPE_LABELS, WORKPLACE_TYPE_LABELS } from "@/lib/careers/format";
import type { CareersJob, Department, EmploymentType, Location, WorkplaceType } from "@/lib/careers/types";

import { JobList } from "./jobs";

const FILTER_KEYS = ["q", "department", "location", "workplace", "type"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function matches(job: CareersJob, f: Record<FilterKey, string>): boolean {
  if (f.department && job.department?.slug !== f.department) return false;
  if (f.location && !job.locations.some((l) => l.slug === f.location)) return false;
  if (f.workplace && job.workplace_type !== f.workplace) return false;
  if (f.type && job.employment_type !== f.type) return false;
  if (f.q) {
    const haystack = [job.title, job.summary, job.department?.name, ...job.locations.map((l) => l.name)]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return f.q
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .every((term) => haystack.includes(term));
  }
  return true;
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 rounded-xl border border-line bg-surface px-3 text-base font-normal sm:text-sm"
      >
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function JobBoard({
  jobs,
  departments,
  locations,
}: {
  jobs: CareersJob[];
  departments: Department[];
  locations: Location[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();

  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<
    FilterKey,
    string
  >;

  const setFilter = (key: FilterKey, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const filtered = jobs.filter((j) => matches(j, filters));
  const selectedFilters = FILTER_KEYS.filter((key) => key !== "q" && filters[key]).length;
  const active = Boolean(filters.q || selectedFilters);

  // Only offer options that have at least one job.
  const deptOptions = departments
    .filter((d) => jobs.some((j) => j.department?.slug === d.slug))
    .map((d) => ({ value: d.slug, label: d.name }));
  const locOptions = locations
    .filter((l) => jobs.some((j) => j.locations.some((jl) => jl.slug === l.slug)))
    .map((l) => ({ value: l.slug, label: l.name }));
  const workplaceOptions = (Object.keys(WORKPLACE_TYPE_LABELS) as WorkplaceType[])
    .filter((w) => jobs.some((j) => j.workplace_type === w))
    .map((w) => ({ value: w, label: WORKPLACE_TYPE_LABELS[w] }));
  const typeOptions = (Object.keys(EMPLOYMENT_TYPE_LABELS) as EmploymentType[])
    .filter((t) => jobs.some((j) => j.employment_type === t))
    .map((t) => ({ value: t, label: EMPLOYMENT_TYPE_LABELS[t] }));

  // Group results by department, in configured department order.
  const groups = new Map<string, { name: string; jobs: CareersJob[] }>();
  for (const d of departments) groups.set(d.slug, { name: d.name, jobs: [] });
  groups.set("", { name: "Other roles", jobs: [] });
  for (const job of filtered) groups.get(job.department?.slug ?? "")?.jobs.push(job);

  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_1fr] lg:gap-10">
      <aside aria-label="Filter jobs" className="lg:sticky lg:top-24 lg:self-start">
        <div className="space-y-4 glass-card rounded-2xl p-4 sm:p-5">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Search
            <span className="relative">
              <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => setFilter("q", e.target.value)}
                placeholder="Title or keyword"
                className="h-11 w-full rounded-xl border border-line bg-surface pr-3 pl-9 text-base font-normal sm:text-sm"
              />
            </span>
          </label>
          <button
            type="button"
            aria-controls={filterPanelId}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((expanded) => !expanded)}
            className="flex min-h-11 w-full items-center justify-between rounded-xl border border-line px-3 text-sm font-semibold hover:bg-brand-soft lg:hidden"
          >
            {selectedFilters ? `Filters (${selectedFilters})` : "Filters"}
            <ChevronDown aria-hidden className={`size-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
          </button>
          <div id={filterPanelId} className={`grid-cols-2 gap-3 lg:grid lg:grid-cols-1 lg:gap-4 ${filtersOpen ? "grid" : "hidden"}`}>
            <Select label="Team" value={filters.department} onChange={(v) => setFilter("department", v)} options={deptOptions} />
            <Select label="Location" value={filters.location} onChange={(v) => setFilter("location", v)} options={locOptions} />
            <Select label="Workplace" value={filters.workplace} onChange={(v) => setFilter("workplace", v)} options={workplaceOptions} />
            <Select label="Job type" value={filters.type} onChange={(v) => setFilter("type", v)} options={typeOptions} />
          </div>
          {active ? (
            <button
              type="button"
              onClick={() => router.replace(pathname, { scroll: false })}
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong"
            >
              <X aria-hidden className="size-4" /> Clear filters
            </button>
          ) : null}
        </div>
      </aside>

      <div>
        <p className="text-sm text-muted" aria-live="polite">
          Showing {filtered.length} of {jobs.length} open {jobs.length === 1 ? "role" : "roles"}
        </p>
        {filtered.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-line p-10 text-center">
            <p className="font-semibold">No roles match those filters.</p>
            <p className="mt-1 text-sm text-muted">Try widening your search, or check back soon.</p>
          </div>
        ) : (
          <div className="mt-4 space-y-8">
            {[...groups.values()]
              .filter((g) => g.jobs.length)
              .map((g) => (
                <section key={g.name} aria-label={g.name}>
                  <h2 className="font-heading mb-4 flex items-baseline gap-2 text-2xl font-semibold">
                    {g.name}
                    <span className="text-base font-normal text-muted">{g.jobs.length}</span>
                  </h2>
                  <JobList jobs={g.jobs} />
                </section>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
