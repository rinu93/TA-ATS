import { Monitor, Users, Video } from "lucide-react";
import Link from "next/link";

import type { Interview, InterviewMode, Office } from "@/lib/ats/types";
import { INTERVIEW_STATUS_LABELS } from "@/lib/ats/types";
import { minutesToTime, timeToMinutes, zonedParts } from "@/lib/scheduling/time";

import { Badge, cx } from "./ui";

/** Server-rendered pieces of the Scheduler. */

export function ModeBadge({ mode, office }: { mode: InterviewMode | null; office?: string | null }) {
  if (!mode) return <Badge className="bg-raised text-muted">Mode not set</Badge>;
  return mode === "f2f" ? (
    <Badge className="bg-brand-soft text-brand">F2F{office ? ` · ${office}` : ""}</Badge>
  ) : (
    <Badge className="bg-accent-soft text-accent">Virtual</Badge>
  );
}

const STATUS_STYLE: Record<Interview["status"], string> = {
  awaiting_candidate: "bg-warning-soft text-warning",
  scheduled: "bg-brand-soft text-brand",
  completed: "bg-success-soft text-success",
  cancelled: "bg-raised text-muted",
  no_show: "bg-danger-soft text-danger",
};

export function InterviewStatusBadge({ status }: { status: Interview["status"] }) {
  return <Badge className={STATUS_STYLE[status]}>{INTERVIEW_STATUS_LABELS[status]}</Badge>;
}

// ---------------------------------------------------------------------------
// Timeline: one row per room (or person), interviews placed by time
// ---------------------------------------------------------------------------
type Lane = { key: string; label: string; sub: string | null; icon: "room" | "video" | "person"; items: Interview[] };

export function DayTimeline({
  interviews,
  office,
  view,
  dayStart,
  dayEnd,
  timeZone,
  now,
  conflictIds,
}: {
  interviews: Interview[];
  office: Office | null;
  view: "rooms" | "people";
  dayStart: string;
  dayEnd: string;
  timeZone: string;
  now: string | null;
  conflictIds: Set<string>;
}) {
  // Show an hour either side of working hours when interviews run over.
  let start = Math.floor(timeToMinutes(dayStart) / 60) * 60;
  let end = Math.ceil(timeToMinutes(dayEnd) / 60) * 60;
  for (const i of interviews) {
    if (!i.starts_at || !i.ends_at) continue;
    start = Math.min(start, Math.floor(zonedParts(i.starts_at, timeZone).minutes / 60) * 60);
    end = Math.max(end, Math.ceil((zonedParts(i.ends_at, timeZone).minutes || 1440) / 60) * 60);
  }
  const span = Math.max(60, end - start);
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => start + i * 60);

  let lanes: Lane[];
  if (view === "rooms") {
    const rooms = office?.rooms.filter((r) => r.is_active) ?? [];
    lanes = [
      ...rooms.map((r) => ({
        key: r.id,
        label: r.name,
        sub: [r.floor, `${r.seats} seats`, r.has_screen ? "screen" : null].filter(Boolean).join(" · "),
        icon: "room" as const,
        items: interviews.filter((i) => i.room_id === r.id),
      })),
      {
        key: "virtual",
        label: "Virtual",
        sub: "video links",
        icon: "video" as const,
        items: interviews.filter((i) => i.mode === "virtual"),
      },
    ];
    const elsewhere = interviews.filter((i) => i.mode === "f2f" && !rooms.some((r) => r.id === i.room_id));
    if (elsewhere.length) {
      lanes.push({ key: "elsewhere", label: "Other offices", sub: null, icon: "room", items: elsewhere });
    }
  } else {
    const people = new Map<string, Lane>();
    for (const i of interviews) {
      for (const p of i.panel) {
        const lane = people.get(p.profile_id) ?? {
          key: p.profile_id,
          label: p.name,
          sub: p.job_title,
          icon: "person" as const,
          items: [],
        };
        lane.items.push(i);
        people.set(p.profile_id, lane);
      }
    }
    lanes = [...people.values()].sort((a, b) => a.label.localeCompare(b.label));
  }

  const pos = (iso: string) => ((zonedParts(iso, timeZone).minutes - start) / span) * 100;
  const nowPct = now ? pos(now) : null;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[44rem]">
        <div className="grid grid-cols-[10rem_1fr] text-[11px] text-muted">
          <span />
          <div className="relative h-5">
            {hours.map((h) => (
              <span
                key={h}
                className="absolute -translate-x-1/2 tabular-nums"
                style={{ left: `${((h - start) / span) * 100}%` }}
              >
                {minutesToTime(h).slice(0, 2)}
              </span>
            ))}
          </div>
        </div>
        {lanes.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">Nothing booked on this day.</p>
        )}
        {lanes.map((lane) => (
          <div key={lane.key} className="grid grid-cols-[10rem_1fr] border-t border-line">
            <div className="flex items-center gap-2 py-2 pr-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-raised text-muted">
                {lane.icon === "video" ? (
                  <Video aria-hidden className="size-3.5" />
                ) : lane.icon === "person" ? (
                  <Users aria-hidden className="size-3.5" />
                ) : (
                  <Monitor aria-hidden className="size-3.5" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{lane.label}</span>
                {lane.sub && <span className="block truncate text-[11px] text-muted">{lane.sub}</span>}
              </span>
            </div>
            <div className="relative min-h-14">
              {hours.map((h) => (
                <span
                  key={h}
                  aria-hidden
                  className="absolute inset-y-0 border-l border-line/60"
                  style={{ left: `${((h - start) / span) * 100}%` }}
                />
              ))}
              {nowPct !== null && nowPct >= 0 && nowPct <= 100 && (
                <span aria-hidden className="absolute inset-y-0 z-10 w-0.5 bg-brand" style={{ left: `${nowPct}%` }} />
              )}
              {lane.items.map((i) => {
                if (!i.starts_at || !i.ends_at) return null;
                const left = pos(i.starts_at);
                const width = Math.max(4, pos(i.ends_at) - left);
                const clash = conflictIds.has(i.id);
                return (
                  <Link
                    key={`${lane.key}-${i.id}`}
                    href={`/ats/scheduler/interviews/${i.id}`}
                    title={`${i.candidate_name} · ${i.stage_name ?? ""} · ${zonedParts(i.starts_at, timeZone).time}`}
                    className={cx(
                      "absolute top-1.5 bottom-1.5 overflow-hidden rounded-lg border px-2 py-1 text-[11px] leading-tight hover:z-20 hover:ring-2 hover:ring-brand",
                      clash
                        ? "border-danger bg-danger-soft"
                        : i.status === "completed"
                          ? "border-line bg-raised opacity-70"
                          : i.status === "no_show"
                            ? "border-danger/40 bg-raised line-through opacity-70"
                            : i.mode === "f2f"
                              ? "border-brand/50 bg-brand-soft"
                              : "border-accent/50 bg-accent-soft",
                    )}
                    style={{ left: `${left}%`, width: `${width}%` }}
                  >
                    <span className="block truncate font-semibold">
                      {clash && "⚠ "}
                      {i.candidate_name}
                    </span>
                    <span className="block truncate text-muted">{i.stage_name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
        <p className="mt-3 flex flex-wrap gap-4 text-[11px] text-muted">
          <Legend className="bg-brand-soft border-brand/50">Face to face</Legend>
          <Legend className="bg-accent-soft border-accent/50">Virtual</Legend>
          <Legend className="bg-raised border-line">Done</Legend>
          <Legend className="bg-danger-soft border-danger">Clash</Legend>
        </p>
      </div>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cx("inline-block size-3 rounded border", className)} />
      {children}
    </span>
  );
}

export function LoadBar({ count, cap }: { count: number; cap: number }) {
  const pct = Math.min(100, (count / Math.max(1, cap)) * 100);
  const tone = count > cap ? "bg-danger" : pct >= 75 ? "bg-warning" : "bg-success";
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-raised">
        <span className={cx("block h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </span>
      <span className="w-10 text-right text-xs tabular-nums text-muted">
        {count}/{cap}
      </span>
    </span>
  );
}
