import { emailButton, emailHtml, escapeHtml as esc } from "@/lib/notify";

/**
 * Ambassador notifications (migration 0138). Pure: event vocabulary, retry policy and the email templates. No I/O.
 * The worker that sends them is src/lib/partners/notifications.ts; the table is public.ambassador_notifications.
 */
export const NOTIFICATION_EVENTS = [
  "application_received_owner",
  "application_received_applicant",
  "application_approved_ambassador",
  "application_approved_owner",
  "application_rejected_applicant",
  "info_requested_applicant",
  "info_response_owner",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];
export type NotificationStatus = "pending" | "processing" | "retry_scheduled" | "sent" | "permanently_failed";

export const OWNER_EVENTS: readonly NotificationEvent[] = ["application_received_owner", "application_approved_owner", "info_response_owner"];

/** Attempt n (1-based) just failed: wait 1m, 2m, 4m, 8m, 16m ... capped at 6h, +/-20% so a provider outage does not get a synchronised stampede. */
export function backoffSeconds(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(60 * 2 ** Math.max(0, attempt - 1), 6 * 3600);
  const jitter = 1 + (random() * 0.4 - 0.2);
  return Math.max(30, Math.round(base * jitter));
}

/** Short, human reference for an application. Not a secret and not an authorisation. */
export const applicationReference = (id: string): string => id.replace(/-/g, "").slice(0, 8).toUpperCase();

export interface MailContext {
  siteUrl: string;
  /** Where the approved ambassador signs in and works. Defaults to the Providia ambassador workspace. */
  workspaceUrl: string;
  supportEmail: string;
  application: {
    id: string;
    name: string;
    email: string;
    institution: string;
    country: string;
    role: string;
    program: string;
    profileUrl: string;
    primaryChannel: string;
    audienceSize: string;
    experience: string;
    motivation: string;
    first30Days: string;
    status: string;
    appliedAt: string;
    decidedAt: string | null;
  };
  level?: string;
  firstMission?: string;
  provisioned?: boolean;
  /** For the owner's approval confirmation: how the ambassador's own approval mail went. */
  approvalMail?: { status: NotificationStatus | "missing"; lastError: string | null };
  payload: Record<string, unknown>;
}

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";
const clean = (s: string) => s.replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim();
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }) + " UTC";
const payloadString = (p: Record<string, unknown>, k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");

const row = (label: string, value: string) =>
  value ? `<tr><td style="padding:8px 12px 8px 0;vertical-align:top;font-size:12px;color:#66736d;white-space:nowrap">${esc(label)}</td><td style="padding:8px 0;font-size:14px;line-height:21px;color:#1f2328;word-break:break-word;overflow-wrap:anywhere">${esc(value).replace(/\n/g, "<br>")}</td></tr>` : "";
const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 4px">${rows}</table>`;
const para = (html: string) => `<p style="margin:0 0 14px">${html}</p>`;
const textBlock = (lines: Array<string | null | false | undefined>) => lines.filter((l): l is string => typeof l === "string").join("\n");

/** Owner's link into the AUTHENTICATED review page. The email never carries an approval action. */
export const reviewUrl = (c: Pick<MailContext, "siteUrl" | "application">) => `${c.siteUrl}/admin/people/ambassadors/${c.application.id}?review=1&utm_source=owner_email&utm_medium=email`;

export function renderOwnerApplication(c: MailContext): Rendered {
  const a = c.application;
  const ref = applicationReference(a.id);
  const url = reviewUrl(c);
  const rows = [
    row("Applicant", a.name), row("Verified email", a.email), row("University / organisation", a.institution), row("Country", a.country), row("Role", a.role),
    row("Programme", a.program), row("Primary channel", a.primaryChannel), row("Audience / community size", a.audienceSize), row("Profile", a.profileUrl),
    row("Experience", a.experience), row("Motivation", a.motivation), row("Proposed first 30 days", a.first30Days),
    row("Application date", when(a.appliedAt)), row("Application ID", `${a.id} (ref ${ref})`), row("Review status", a.status),
  ].join("");
  return {
    subject: `New Providia Ambassador Application — ${clean(a.name)}`,
    html: emailHtml(
      "New ambassador application",
      `${para(`<strong>${esc(a.name)}</strong> has applied to the Providia Ambassador programme. The email address below was verified through their Providia account.`)}${table(rows)}${emailButton(url, "Review Application")}<p style="margin:12px 0 0;font-size:13px;color:#66736d">The button opens the admin review page. You will be asked to sign in, and nothing is approved from this email.</p>`,
      "Owner notification. Sent to the address configured as OWNER_EMAIL.",
    ),
    text: textBlock([
      `New Providia Ambassador Application — ${clean(a.name)}`, "",
      `Applicant: ${a.name}`, `Verified email: ${a.email}`, `University / organisation: ${a.institution}`, `Country: ${a.country}`, `Role: ${a.role}`,
      a.program && `Programme: ${a.program}`, `Primary channel: ${a.primaryChannel}`, a.audienceSize && `Audience size: ${a.audienceSize}`, a.profileUrl && `Profile: ${a.profileUrl}`, "",
      `Experience: ${a.experience}`, "", `Motivation: ${a.motivation}`, "", `Proposed first 30 days: ${a.first30Days}`, "",
      `Application date: ${when(a.appliedAt)}`, `Application ID: ${a.id} (ref ${ref})`, `Review status: ${a.status}`, "",
      `Review Application (sign in required): ${url}`,
    ]),
  };
}

export function renderApplicantAck(c: MailContext): Rendered {
  const a = c.application;
  const ref = applicationReference(a.id);
  const url = `${c.workspaceUrl}?utm_source=ambassador_ack&utm_medium=email&utm_campaign=ambassador_application`;
  return {
    subject: "We received your Providia Ambassador application",
    html: emailHtml(
      "We received your application",
      `${para(`Hi ${esc(firstName(a.name))},`)}${para(`Thank you for applying to be a Providia Ambassador${a.institution ? ` for <strong>${esc(a.institution)}</strong>` : ""}. Your application is saved and with our team.`)}${table(row("Reference", ref) + row("Status", "Under review") + row("Received", when(a.appliedAt)))}${para("<strong>What happens next</strong>")}<ol style=\"margin:0 0 14px;padding-left:20px\"><li>We read every application ourselves.</li><li>If we need anything more, we will email you a link to reply.</li><li>You will get an email when there is a decision.</li></ol>${emailButton(url, "Check my application status")}<p style="margin:12px 0 0;font-size:13px;color:#66736d">You will be asked to sign in with the Providia account you applied with.</p>`,
      "You received this because you applied to the Providia Ambassador programme.",
    ),
    text: textBlock([`Hi ${firstName(a.name)},`, "", "Thank you for applying to be a Providia Ambassador. Your application is saved and with our team.", "", `Reference: ${ref}`, "Status: Under review", `Received: ${when(a.appliedAt)}`, "",
      "What happens next:", "1. We read every application ourselves.", "2. If we need anything more, we will email you a link to reply.", "3. You will get an email when there is a decision.", "",
      `Check your application status (sign in required): ${url}`]),
  };
}

export function renderApproval(c: MailContext): Rendered {
  const a = c.application;
  const url = `${c.workspaceUrl}?utm_source=ambassador_approval&utm_medium=email&utm_campaign=ambassador_onboarding`;
  const resources = `${c.workspaceUrl}?utm_source=ambassador_approval&utm_medium=email&utm_campaign=ambassador_onboarding#resources`;
  const level = c.level || "Starter";
  return {
    subject: "You're Approved! Welcome to the Providia Ambassador Network",
    html: emailHtml(
      "You're approved. Welcome to the Providia Ambassador Network",
      `${para(`Hi ${esc(firstName(a.name))},`)}${para(`Congratulations. Your application${a.institution ? ` for <strong>${esc(a.institution)}</strong>` : ""} has been <strong>approved</strong>.`)}${table(row("Your level", level) + row("Community", a.institution) + row("Your role", "Help students and educators in your community find credible opportunities through Providia, using approved materials and your own tracked links."))}${para("<strong>Your first steps</strong>")}<ol style=\"margin:0 0 14px;padding-left:20px\"><li>Sign in with your verified Providia account (the one you applied with) and press the button below to activate your workspace.</li><li>Your referral links appear in your workspace once it is active. Use the link for the channel you actually share on.</li>${c.firstMission ? `<li>Your first mission is waiting: <strong>${esc(c.firstMission)}</strong>.</li>` : "<li>Open your first mission from the Missions tab.</li>"}</ol>${emailButton(url, "Activate My Ambassador Workspace")}${para(`The approved ambassador resource kit (messages, templates and guides) is here: <a href="${esc(resources)}" style="color:#0b5d3b">open the resource kit</a>.`)}${para("<strong>How progress is tracked.</strong> Your level reflects verified outcomes: students who joined through your links and became active, and missions our team has verified. Clicks and sign-ups alone do not move you up.")}${para("<strong>Rewards and earning.</strong> Recognition and resources unlock as you progress. Earning eligibility opens at a higher level and only on verified paid subscriptions, under the commission policy in force at the time. It is eligibility, not a guaranteed income.")}<p style=\"margin:0;font-size:13px;color:#66736d\">Questions? Reply to this email or write to ${esc(c.supportEmail)}. We never ask for your password.</p>`,
      "You received this because your Providia Ambassador application was approved.",
    ),
    text: textBlock([`Hi ${firstName(a.name)},`, "", `Congratulations. Your application${a.institution ? ` for ${a.institution}` : ""} has been approved.`, "", `Your level: ${level}`, a.institution && `Community: ${a.institution}`, "",
      "Your first steps:", "1. Sign in with your verified Providia account (the one you applied with) and open the link below to activate your workspace.", "2. Your referral links appear in your workspace once it is active.",
      c.firstMission ? `3. Your first mission is waiting: ${c.firstMission}.` : "3. Open your first mission from the Missions tab.", "",
      `Activate My Ambassador Workspace: ${url}`, `Resource kit: ${resources}`, "",
      "How progress is tracked: your level reflects verified outcomes (students who became active, missions our team verified). Clicks and sign-ups alone do not move you up.", "",
      "Rewards and earning: recognition and resources unlock as you progress. Earning eligibility opens at a higher level and only on verified paid subscriptions, under the commission policy in force at the time. It is eligibility, not guaranteed income.", "",
      `Questions? Reply to this email or write to ${c.supportEmail}. We never ask for your password.`]),
  };
}

export function renderOwnerApproval(c: MailContext): Rendered {
  const a = c.application;
  const mail = c.approvalMail;
  const mailLine = !mail || mail.status === "missing" ? "No approval email is on record" : mail.status === "sent" ? "Accepted by the email provider" : mail.status === "permanently_failed" ? `FAILED permanently (${mail.lastError ?? "unknown error"}). Use Resend in the admin review page` : `Not delivered yet (${mail.status.replace(/_/g, " ")}); the system keeps retrying`;
  const onboard = c.provisioned ? "Provisioned: first mission assigned" : "NOT provisioned: no mission is assigned yet";
  const url = reviewUrl(c);
  const approvedAt = payloadString(c.payload, "approvedAt") || a.decidedAt || a.appliedAt;
  const failing = (mail && mail.status === "permanently_failed") || !c.provisioned;
  return {
    subject: `${failing ? "Action needed: " : ""}Ambassador approved — ${clean(a.name)}`,
    html: emailHtml(
      failing ? "Approved, with something to fix" : "Approval complete",
      `${para(`<strong>${esc(a.name)}</strong> was approved${payloadString(c.payload, "decidedBy") ? ` by ${esc(payloadString(c.payload, "decidedBy"))}` : ""}.`)}${table(row("Approved at", when(approvedAt)) + row("Ambassador ID", a.id) + row("Approval email", mailLine) + row("Onboarding", onboard))}${emailButton(url, "Open in admin")}`,
      "Owner confirmation.",
    ),
    text: textBlock([`${a.name} was approved.`, `Approved at: ${when(approvedAt)}`, `Ambassador ID: ${a.id}`, `Approval email: ${mailLine}`, `Onboarding: ${onboard}`, "", `Open in admin: ${url}`]),
  };
}

export function renderRejection(c: MailContext): Rendered {
  const a = c.application;
  const reason = payloadString(c.payload, "reason").trim();
  return {
    subject: "Your Providia Ambassador application",
    html: emailHtml(
      "Update on your application",
      `${para(`Hi ${esc(firstName(a.name))},`)}${para("Thank you for taking the time to apply to the Providia Ambassador programme and for your interest in helping students find opportunities.")}${para("After careful review we are not able to offer you a place in the programme at this time.")}${reason ? para(`<strong>A note from the review team</strong><br>${esc(reason).replace(/\n/g, "<br>")}`) : ""}${para("This is not a judgement of you. Your Providia account and everything in it are unchanged, and we hope you keep using Providia.")}`,
      "You received this because you applied to the Providia Ambassador programme.",
    ),
    text: textBlock([`Hi ${firstName(a.name)},`, "", "Thank you for taking the time to apply to the Providia Ambassador programme and for your interest in helping students find opportunities.", "",
      "After careful review we are not able to offer you a place in the programme at this time.", reason && "", reason && `A note from the review team: ${reason}`, "",
      "This is not a judgement of you. Your Providia account and everything in it are unchanged, and we hope you keep using Providia."]),
  };
}

export function renderInfoRequest(c: MailContext): Rendered {
  const a = c.application;
  const message = payloadString(c.payload, "message");
  const requestId = payloadString(c.payload, "requestId");
  const url = `${c.workspaceUrl}?info=${encodeURIComponent(requestId)}&utm_source=ambassador_info&utm_medium=email&utm_campaign=ambassador_application`;
  return {
    subject: "A quick question about your Providia Ambassador application",
    html: emailHtml(
      "We need a little more information",
      `${para(`Hi ${esc(firstName(a.name))},`)}${para("Thank you for applying. Before we decide, our team has a question:")}<blockquote style="margin:0 0 14px;padding:10px 14px;border-left:3px solid #0b5d3b;background:#f4f5f7;font-size:14px;line-height:21px">${esc(message).replace(/\n/g, "<br>")}</blockquote>${emailButton(url, "Reply to the team")}<p style="margin:12px 0 0;font-size:13px;color:#66736d">You will be asked to sign in with the Providia account you applied with. Your answer is added to your application; you do not need to apply again.</p>`,
      "You received this because you applied to the Providia Ambassador programme.",
    ),
    text: textBlock([`Hi ${firstName(a.name)},`, "", "Thank you for applying. Before we decide, our team has a question:", "", message, "", `Reply to the team (sign in required): ${url}`, "", "Your answer is added to your application; you do not need to apply again."]),
  };
}

export function renderInfoResponse(c: MailContext): Rendered {
  const a = c.application;
  const url = reviewUrl(c);
  return {
    subject: `Applicant replied — ${clean(a.name)}`,
    html: emailHtml("An applicant answered your question", `${para(`<strong>${esc(a.name)}</strong> replied to your request for more information.`)}${emailButton(url, "Review Application")}`, "Owner notification."),
    text: textBlock([`${a.name} replied to your request for more information.`, "", `Review Application (sign in required): ${url}`]),
  };
}

export function render(event: NotificationEvent, c: MailContext): Rendered {
  switch (event) {
    case "application_received_owner": return renderOwnerApplication(c);
    case "application_received_applicant": return renderApplicantAck(c);
    case "application_approved_ambassador": return renderApproval(c);
    case "application_approved_owner": return renderOwnerApproval(c);
    case "application_rejected_applicant": return renderRejection(c);
    case "info_requested_applicant": return renderInfoRequest(c);
    case "info_response_owner": return renderInfoResponse(c);
  }
}
