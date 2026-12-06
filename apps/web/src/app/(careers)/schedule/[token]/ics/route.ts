import { COMPANY } from "@/lib/scheduling/messages";
import { getSelfSchedule, TOKEN } from "@/lib/scheduling/self-schedule";
import { buildIcs } from "@/lib/scheduling/time";
import { siteUrl } from "@/lib/site";

/** Calendar file for the candidate. The token is the credential. */
export async function GET(_req: Request, ctx: RouteContext<"/schedule/[token]/ics">) {
  const { token } = await ctx.params;
  if (!TOKEN.test(token)) return new Response("Not found", { status: 404 });
  const s = await getSelfSchedule(token);
  if (!s || s.status !== "scheduled" || !s.starts_at || !s.ends_at) return new Response("Not found", { status: 404 });
  const where =
    s.mode === "virtual"
      ? (s.meeting_url ?? "Video call")
      : [s.room?.name, s.room?.floor, s.location?.name, s.location?.address].filter(Boolean).join(", ");
  const ics = buildIcs({
    uid: `interview-${token}@tripigo-talent`,
    start: s.starts_at,
    end: s.ends_at,
    summary: `${s.stage_name ?? "Interview"} with ${COMPANY}: ${s.job_title}`,
    description: [
      `You'll meet: ${s.panel.map((p) => p.name).join(", ")}`,
      s.mode === "f2f" ? "Please bring a government photo ID for your visitor pass." : "",
      `Details: ${siteUrl()}/schedule/${token}`,
    ]
      .filter(Boolean)
      .join("\n"),
    location: where,
    url: `${siteUrl()}/schedule/${token}`,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="interview.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
