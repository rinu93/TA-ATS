import { getInterview } from "@/lib/ats/scheduler";
import { COMPANY } from "@/lib/scheduling/messages";
import { buildIcs } from "@/lib/scheduling/time";
import { siteUrl } from "@/lib/site";

/** Calendar file for the panel. getInterview checks the caller is staff. */
export async function GET(_req: Request, ctx: RouteContext<"/ats/scheduler/interviews/[id]/ics">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const found = await getInterview(id);
  const iv = found?.interview;
  if (!iv || !iv.starts_at || !iv.ends_at) return new Response("Not found", { status: 404 });
  const where =
    iv.mode === "virtual"
      ? (iv.meeting_url ?? "Video call")
      : [iv.room_name, iv.room_floor, iv.location_name, iv.location_address].filter(Boolean).join(", ");
  const ics = buildIcs({
    uid: `interview-${iv.id}@tripigo-talent`,
    start: iv.starts_at,
    end: iv.ends_at,
    summary: `${iv.stage_name ?? "Interview"}: ${iv.candidate_name}, ${iv.job_title}`,
    description: [
      `${COMPANY} · ${iv.mode === "f2f" ? "Face to face" : "Virtual"}`,
      `Panel: ${iv.panel.map((p) => `${p.name}${p.focus ? ` (${p.focus})` : ""}`).join(", ")}`,
      `Candidate: ${siteUrl()}/ats/candidates/${iv.candidate_id}`,
    ].join("\n"),
    location: where,
    url: `${siteUrl()}/ats/scheduler/interviews/${iv.id}`,
    status: iv.status === "cancelled" ? "CANCELLED" : "CONFIRMED",
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="interview-${iv.id.slice(0, 8)}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
