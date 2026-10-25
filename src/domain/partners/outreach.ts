import { createHash } from "node:crypto";

/**
 * Partner outreach (M24): who may be approached, what may be said, and when a message may leave. Mirrors migration 0078, which
 * enforces the same rules in the database so no caller can route around them. Pure and deterministic; no I/O.
 *
 *  1. Targets are providers from the source network with a VERIFIED domain, addressed only at a recorded partnership contact whose
 *     address or form sits under that verified domain. Never a guessed address, never a bought list.
 *  2. A human approves the EXACT text. Editing after approval withdraws the approval.
 *  3. One open outreach per partner and topic; a cool-down after the last send; a suppression list; a decline suppresses.
 *  4. Dry run and export never send and never change state beyond an export timestamp.
 *  5. The content leads with something usable, never with "partner with us".
 */
export const UTILITIES = ["opportunity_feed", "funding_intelligence", "readiness_resources", "roadmap"] as const;
export type Utility = (typeof UTILITIES)[number];
export const DEFAULT_COOLDOWN_DAYS = 45;

export type Blocker =
  | "no_provider" | "provider_unverified" | "no_contact" | "contact_not_provider" | "contact_wrong_purpose" | "contact_channel_mismatch"
  | "contact_domain_unverified" | "partner_suppressed" | "cooldown_active";

export interface ContactFact { id: number; providerId: string; purpose: string; kind: "email" | "form_url" | "phone"; value: string }
export interface DomainFact { providerId: string; domain: string; verified: boolean }
export interface TargetFacts {
  providerId: string | null;
  contact: ContactFact | null;
  channel: "email" | "form" | "call" | "dm" | "meeting" | "other";
  domains: DomainFact[];
  suppressions: Array<{ scope: "provider" | "domain" | "contact"; value: string }>;
  /** ISO timestamps of outreach already sent to this partner. */
  sentAt: string[];
  now: Date;
  cooldownDays?: number;
}

/** Host of an address or form URL, lowercase; null when it has none. */
export function hostOf(contact: Pick<ContactFact, "kind" | "value">): string | null {
  if (contact.kind === "email") {
    const at = contact.value.lastIndexOf("@");
    return at > 0 ? contact.value.slice(at + 1).toLowerCase() : null;
  }
  if (contact.kind === "form_url") {
    const m = /^https:\/\/([^/:?#]+)/i.exec(contact.value);
    return m ? m[1]!.toLowerCase() : null;
  }
  return null;
}

/** `host` is the domain or a true subdomain of it: `pa.org.evil.example` is not `pa.org`, `notpa.org` is not `pa.org`. */
export const underDomain = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);

/** The first reason this target may not be approached, or "ok". Same order as partners_provider_blockers() in SQL. */
export function outreachBlockers(f: TargetFacts): Blocker | "ok" {
  if (!f.providerId) return "no_provider";
  const verified = f.domains.filter((d) => d.providerId === f.providerId && d.verified);
  if (!verified.length) return "provider_unverified";
  const c = f.contact;
  if (!c) return "no_contact";
  if (c.providerId !== f.providerId) return "contact_not_provider";
  if (c.purpose !== "partnership") return "contact_wrong_purpose";
  if ((f.channel === "email" && c.kind !== "email") || (f.channel === "form" && c.kind !== "form_url") || (f.channel === "call" && c.kind !== "phone")) return "contact_channel_mismatch";
  const host = hostOf(c);
  if ((c.kind === "email" || c.kind === "form_url") && !(host && verified.some((d) => underDomain(host, d.domain)))) return "contact_domain_unverified";
  const lowered = c.value.toLowerCase();
  if (f.suppressions.some((s) => (s.scope === "provider" && s.value === f.providerId!.toLowerCase()) || (s.scope === "contact" && s.value === lowered) || (s.scope === "domain" && host !== null && underDomain(host, s.value)))) return "partner_suppressed";
  const cool = (f.cooldownDays ?? DEFAULT_COOLDOWN_DAYS) * 86_400_000;
  if (f.sentAt.some((t) => f.now.getTime() - new Date(t).getTime() < cool)) return "cooldown_active";
  return "ok";
}

/** Same construction as the database: sha256 of subject, a newline, then body, as UTF-8. */
export const contentHash = (subject: string, body: string): string => createHash("sha256").update(`${subject}\n${body}`, "utf8").digest("hex");

export interface OutreachState {
  status: "planned" | "sent" | "replied" | "agreed" | "declined" | "no_response";
  approvalState: "draft" | "approved" | "rejected";
  approvedHash: string | null;
  subject: string | null;
  body: string | null;
}
export type SendDecision = { ok: true } | { ok: false; reason: "not_planned" | "incomplete" | "not_approved" | "content_changed" | Blocker };

/** May this outreach be sent now? The only function the send path consults; the database repeats it as a trigger. */
export function canSend(o: OutreachState, target: TargetFacts): SendDecision {
  if (o.status !== "planned") return { ok: false, reason: "not_planned" };
  if (!o.subject || !o.body) return { ok: false, reason: "incomplete" };
  if (o.approvalState !== "approved" || !o.approvedHash) return { ok: false, reason: "not_approved" };
  if (o.approvedHash !== contentHash(o.subject, o.body)) return { ok: false, reason: "content_changed" };
  const b = outreachBlockers(target);
  return b === "ok" ? { ok: true } : { ok: false, reason: b };
}

/** One open outreach per partner and topic: planned or sent (awaiting an answer) blocks a new one. */
export const hasOpenOutreach = (existing: Array<{ partnerId: string; topic: string; status: OutreachState["status"] }>, partnerId: string, topic: string): boolean =>
  existing.some((o) => o.partnerId === partnerId && o.topic === topic && (o.status === "planned" || o.status === "sent"));

// ───────────────────────── utility-led content ─────────────────────────

export interface ProviderUtilityFacts {
  providerName: string;
  /** Verified, currently listed opportunities from this provider in the public catalogue (honest count, may be 0). */
  verifiedListings: number;
  /** Most recent verification date among them, ISO, or null. */
  lastVerified: string | null;
  siteUrl: string;
  widgetKeyExample?: string;
}
export interface OutreachDraft { subject: string; body: string; utility: Utility; topic: string }

const FORBIDDEN_OPENERS = [/partner with us/i, /we would love to partner/i, /collaboration opportunity/i, /exciting opportunity/i, /synerg/i];
/** The opening sentence must offer a usable thing. Exported so tests can assert the rule on every utility. */
export const leadsWithUtility = (body: string): boolean => {
  const first = body.split(/\n\s*\n/).slice(1, 2).join(" ").trim() || body.slice(0, 280);
  return !FORBIDDEN_OPENERS.some((r) => r.test(first)) && /(feed|widget|listing|roadmap|checklist|summary|page)/i.test(first);
};

/**
 * Compose outreach that leads with a usable utility. Every figure comes from `facts`; nothing is invented. When Providia lists
 * nothing from the provider, the message says so and offers only the general utility instead of pretending.
 */
export function composeOutreach(utility: Utility, f: ProviderUtilityFacts): OutreachDraft {
  const site = f.siteUrl.replace(/\/$/, "");
  const own = f.verifiedListings > 0 ? `Providia currently lists ${f.verifiedListings} verified ${f.verifiedListings === 1 ? "opportunity" : "opportunities"} from ${f.providerName}${f.lastVerified ? `, last checked against your official pages on ${f.lastVerified}` : ""}.` : `Providia does not currently list a ${f.providerName} opportunity, so nothing of yours is shown today.`;
  const key = f.widgetKeyExample ?? "pk_yourkey";
  const things: Record<Utility, { topic: string; subject: string; lead: string; detail: string }> = {
    opportunity_feed: {
      topic: "opportunity-feed",
      subject: `A free verified-opportunities feed you can put on ${f.providerName}'s site`,
      lead: `Here is a free feed of verified scholarships, fellowships and grants that you can embed on a page of your site with one iframe. It lists only opportunities whose official pages Providia has checked, shows the deadline and the date it was last verified, and links back to the source.`,
      detail: `Embed it: <iframe src="${site}/embed/v1/opportunities?key=${key}" title="Verified opportunities" width="100%" height="520" loading="lazy" style="border:0"></iframe>`,
    },
    funding_intelligence: {
      topic: "funding-intelligence",
      subject: `A free funding summary for your students, built from verified listings`,
      lead: `Here is a free funding widget that lists currently open, verified funding with the amount as published and the deadline, ordered by how fully the award is funded. It reads only public, checked data and shows when each entry was last verified.`,
      detail: `Embed it: <iframe src="${site}/embed/v1/funding?key=${key}" title="Open funding" width="100%" height="520" loading="lazy" style="border:0"></iframe>`,
    },
    readiness_resources: {
      topic: "readiness-resources",
      subject: `A free application-readiness checklist drawn from real listings`,
      lead: `Here is a free readiness checklist page for students preparing applications. It shows which documents the open, verified listings ask for most often, counted from the listings themselves, with a link to Providia's free eligibility checker.`,
      detail: `Embed it: <iframe src="${site}/embed/v1/readiness?key=${key}" title="Application readiness" width="100%" height="520" loading="lazy" style="border:0"></iframe>`,
    },
    roadmap: {
      topic: "roadmap",
      subject: `A free learning roadmap widget for career services`,
      lead: `Here is a free roadmap widget that shows an ordered learning path, course by course, from Providia's published curriculum, with the hours each course takes. Only published courses are listed.`,
      detail: `Embed it: <iframe src="${site}/embed/v1/roadmap?key=${key}" title="Learning roadmap" width="100%" height="520" loading="lazy" style="border:0"></iframe>`,
    },
  };
  const t = things[utility];
  const body = [
    `Hello,`,
    t.lead,
    `${own} ${t.detail}`,
    `It costs nothing, needs no account and sets no cookies. The widget cannot change any data. A small "Powered by Providia" link sits at the bottom, and you can limit which sites may frame it.`,
    `If it is useful, you are welcome to use it as it is. If you would rather not hear from us again, reply "no" and we will not write to you again.`,
    `Providia, ${site}`,
  ].join("\n\n");
  return { subject: t.subject, body, utility, topic: t.topic };
}
