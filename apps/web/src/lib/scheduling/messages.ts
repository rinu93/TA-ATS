// Ready-to-send wording for each person an interview involves. The Templates
// release will let recruiters edit these and send them automatically; until
// then the Scheduler shows them with a copy button. Pure, no framework imports.

import { durationLabel, rangeLabel, slotLabel } from "./time.ts";

export const COMPANY = "Tripigo";

export interface MessageInput {
  company: string;
  candidateFirstName: string;
  candidateName: string;
  jobTitle: string;
  stageName: string;
  mode: "f2f" | "virtual";
  durationMinutes: number;
  timeZone: string;
  startsAt: string | null;
  endsAt: string | null;
  officeName: string | null;
  officeAddress: string | null;
  roomName: string | null;
  roomFloor: string | null;
  meetingUrl: string | null;
  panel: { name: string; focus: string | null; is_required: boolean }[];
  selfScheduleUrl: string | null;
  candidateUrl: string | null;
}

export interface OutgoingMessage {
  audience: "Candidate" | "Panel" | "Reception";
  channel: string;
  subject: string;
  body: string;
}

function when(m: MessageInput): string {
  if (!m.startsAt || !m.endsAt) return "";
  return `${slotLabel(m.startsAt, m.timeZone).split(",")[0]}, ${rangeLabel(m.startsAt, m.endsAt, m.timeZone)} IST`;
}

function where(m: MessageInput): string {
  if (m.mode === "virtual") return m.meetingUrl ? `Video call: ${m.meetingUrl}` : "Video call (link to follow)";
  const room = [m.roomName, m.roomFloor].filter(Boolean).join(", ");
  return [m.officeName, room, m.officeAddress].filter(Boolean).join(" · ");
}

function names(panel: MessageInput["panel"]): string {
  const list = panel.map((p) => p.name.split(" ")[0]);
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

export function buildMessages(m: MessageInput): OutgoingMessage[] {
  const out: OutgoingMessage[] = [];
  const modeWord = m.mode === "f2f" ? "face to face" : "virtual";

  if (m.selfScheduleUrl && !m.startsAt) {
    out.push({
      audience: "Candidate",
      channel: "Email · WhatsApp",
      subject: `Pick a time for your ${m.stageName}, ${m.company}`,
      body: [
        `Hi ${m.candidateFirstName},`,
        "",
        `Thanks for your time so far on the ${m.jobTitle} role. The next step is a ${durationLabel(m.durationMinutes)} ${modeWord} ${m.stageName} with ${names(m.panel)}.`,
        "",
        `Please pick a time that suits you here: ${m.selfScheduleUrl}`,
        "",
        "If none of the times work, the same page lets you tell us what does.",
        "",
        `Team ${m.company}`,
      ].join("\n"),
    });
  } else if (m.startsAt) {
    out.push({
      audience: "Candidate",
      channel: "Email · WhatsApp · calendar invite",
      subject: `Your ${m.stageName} with ${m.company}: ${when(m)}`,
      body: [
        `Hi ${m.candidateFirstName},`,
        "",
        `You're confirmed for your ${m.stageName} for the ${m.jobTitle} role.`,
        "",
        `When: ${when(m)} (${durationLabel(m.durationMinutes)})`,
        `Where: ${where(m)}`,
        `You'll meet: ${m.panel.map((p) => p.name).join(", ")}`,
        ...(m.mode === "f2f" ? ["Please bring a government photo ID for your visitor pass."] : []),
        ...(m.selfScheduleUrl ? ["", `Need to change it? Up to 24 hours before: ${m.selfScheduleUrl}`] : []),
        "",
        `See you soon,`,
        `Team ${m.company}`,
      ].join("\n"),
    });
  }

  if (m.startsAt) {
    out.push({
      audience: "Panel",
      channel: "Calendar invite",
      subject: `${m.stageName}: ${m.candidateName}, ${m.jobTitle}`,
      body: [
        `${m.stageName} with ${m.candidateName} for ${m.jobTitle}.`,
        `${when(m)} · ${where(m)}`,
        "",
        "Panel and focus areas:",
        ...m.panel.map((p) => `• ${p.name}${p.focus ? `: ${p.focus}` : ""}${p.is_required ? "" : " (optional)"}`),
        ...(m.candidateUrl ? ["", `Profile, CV and notes: ${m.candidateUrl}`] : []),
        "",
        "Please add your feedback in the ATS within 24 hours.",
      ].join("\n"),
    });
    if (m.mode === "f2f") {
      out.push({
        audience: "Reception",
        channel: "Email",
        subject: `Visitor: ${m.candidateName}, ${when(m)}`,
        body: [
          `Please prepare a visitor pass for ${m.candidateName}, arriving for a ${m.stageName}.`,
          `${when(m)} · ${[m.roomName, m.roomFloor].filter(Boolean).join(", ")}`,
          `Host: ${m.panel[0]?.name ?? ""}`,
        ].join("\n"),
      });
    }
  }
  return out;
}
