/**
 * Value moments (M23). A referral is offered around a genuine moment of value, not as a raw invite count.
 *
 * A share is a small frozen snapshot at an unguessable URL. Its payload can hold ONLY the keys below, none of which is
 * free text. Titles and dates are looked up from the public catalogue when the page renders, so a share can never carry
 * a name, an email, a CGPA, a country, a document or anything the member typed. Keys that describe the member's own result
 * (`verdict`, `band`, `status`) are stored only when the member explicitly chose them (`fields`).
 *
 * This file mirrors referral_share_create() in migration 0076 (tests assert both reject the same inputs).
 */
export const MOMENTS = ["eligibility_insight", "readiness_diagnosis", "learning_milestone", "opportunity_discovery", "application_milestone"] as const;
export type Moment = (typeof MOMENTS)[number];
export type LinkMoment = Moment | "general";

export const MOMENT_LABEL: Record<LinkMoment, string> = {
  general: "Invite",
  eligibility_insight: "Eligibility insight",
  readiness_diagnosis: "Readiness diagnosis",
  learning_milestone: "Learning milestone",
  opportunity_discovery: "Opportunity discovery",
  application_milestone: "Application milestone",
};

/** Keys a payload may contain, per moment. */
export const ALLOWED_KEYS: Record<Moment, readonly string[]> = {
  opportunity_discovery: ["opportunities"],
  eligibility_insight: ["opportunity", "verdict"],
  readiness_diagnosis: ["role", "band"],
  learning_milestone: ["course", "milestone"],
  application_milestone: ["opportunity", "status"],
};

/** Keys that describe the member's own result: included only on an explicit choice. */
export const PRIVATE_KEYS = ["verdict", "band", "status"] as const;
export type PrivateKey = (typeof PRIVATE_KEYS)[number];

export const VERDICTS = ["likely", "possible", "unlikely"] as const;
export const BANDS = ["Ready", "Building", "Needs Evidence", "Missing Skill"] as const;
export const MILESTONES = ["started", "completed"] as const;
export const APPLICATION_STATUSES = ["in-progress", "submitted"] as const;
export const MAX_OPPORTUNITIES = 5;

export type SharePayload = Partial<{
  opportunities: string[];
  opportunity: string;
  role: string;
  course: string;
  verdict: (typeof VERDICTS)[number];
  band: (typeof BANDS)[number];
  milestone: (typeof MILESTONES)[number];
  status: (typeof APPLICATION_STATUSES)[number];
}>;

const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
const WORDS = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,119}$/;

export interface ShareInput {
  moment: string;
  /** Raw values from the caller. Anything not allowed for the moment is rejected, never ignored. */
  values: Record<string, unknown>;
  /** The private keys the member explicitly chose to include. */
  fields?: readonly string[];
}
export type ShareResult = { ok: true; moment: Moment; payload: SharePayload; fields: PrivateKey[] } | { ok: false; error: ShareError; detail?: string };
export type ShareError = "bad_moment" | "forbidden_key" | "bad_payload" | "bad_fields" | "private_field_not_chosen";

const isMoment = (m: string): m is Moment => (MOMENTS as readonly string[]).includes(m);
const isPrivate = (k: string): k is PrivateKey => (PRIVATE_KEYS as readonly string[]).includes(k);
const oneOf = <T extends readonly string[]>(list: T, v: unknown): v is T[number] => typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Validate a share request. Deterministic, no I/O. Server code additionally verifies claims about the member's own progress
 * (completion, application state) and computes the readiness band itself; this function only decides what MAY be stored.
 */
export function buildSharePayload(input: ShareInput): ShareResult {
  if (!isMoment(input.moment)) return { ok: false, error: "bad_moment" };
  const moment = input.moment;
  const allowed = ALLOWED_KEYS[moment];
  const fields = [...(input.fields ?? [])];
  const keys = Object.keys(input.values);
  for (const k of keys) if (!allowed.includes(k)) return { ok: false, error: "forbidden_key", detail: k };
  for (const f of fields) if (!isPrivate(f) || !keys.includes(f)) return { ok: false, error: "bad_fields", detail: f };
  for (const k of keys) if (isPrivate(k) && !fields.includes(k)) return { ok: false, error: "private_field_not_chosen", detail: k };

  const payload: SharePayload = {};
  for (const k of keys) {
    const v = input.values[k];
    switch (k) {
      case "opportunities":
        if (!Array.isArray(v) || v.length < 1 || v.length > MAX_OPPORTUNITIES || v.some((x) => typeof x !== "string" || !SLUG.test(x))) return { ok: false, error: "bad_payload", detail: k };
        payload.opportunities = [...new Set(v as string[])];
        break;
      case "opportunity":
      case "role":
      case "course":
        if (typeof v !== "string" || !(k === "role" ? WORDS : SLUG).test(v)) return { ok: false, error: "bad_payload", detail: k };
        payload[k] = v;
        break;
      case "verdict":
        if (!oneOf(VERDICTS, v)) return { ok: false, error: "bad_payload", detail: k };
        payload.verdict = v;
        break;
      case "band":
        if (!oneOf(BANDS, v)) return { ok: false, error: "bad_payload", detail: k };
        payload.band = v;
        break;
      case "milestone":
        if (!oneOf(MILESTONES, v)) return { ok: false, error: "bad_payload", detail: k };
        payload.milestone = v;
        break;
      case "status":
        if (!oneOf(APPLICATION_STATUSES, v)) return { ok: false, error: "bad_payload", detail: k };
        payload.status = v;
        break;
    }
  }
  // Each moment needs its subject. A share with nothing to say is not a share.
  const needs: Record<Moment, string> = { opportunity_discovery: "opportunities", eligibility_insight: "opportunity", readiness_diagnosis: "role", learning_milestone: "course", application_milestone: "opportunity" };
  if (!(needs[moment] in payload)) return { ok: false, error: "bad_payload", detail: needs[moment] };
  if (moment === "learning_milestone" && !payload.milestone) return { ok: false, error: "bad_payload", detail: "milestone" };
  return { ok: true, moment, payload, fields: fields as PrivateKey[] };
}

/** What the public share page may show: only values resolved from public catalogues plus the explicitly chosen result. */
export interface ShareView {
  moment: Moment;
  headline: string;
  items: Array<{ label: string; href: string | null; detail: string | null }>;
  /** The member's own result, present only when they chose to include it. Always flagged as self-shared. */
  sharedResult: string | null;
  /** Plain statement of how much Providia vouches for. */
  basis: string;
}

export interface ShareCatalogue {
  opportunity(slug: string): { title: string; programmeSlug: string; deadline: string | null } | null;
  course(slug: string): { title: string } | null;
  role(id: string): { name: string } | null;
}

/** Resolve a stored payload against the public catalogue. Unknown slugs are dropped, never echoed. Returns null when nothing resolves. */
export function resolveShareView(moment: string, payload: Record<string, unknown>, fields: readonly string[], cat: ShareCatalogue): ShareView | null {
  if (!isMoment(moment)) return null;
  const chosen = (k: PrivateKey) => fields.includes(k) && typeof payload[k] === "string";
  const opp = (slug: unknown) => (typeof slug === "string" ? cat.opportunity(slug) : null);
  const oppItem = (o: NonNullable<ReturnType<typeof opp>>) => ({ label: o.title, href: `/opportunities/${encodeURIComponent(o.programmeSlug)}`, detail: o.deadline ? `Deadline ${o.deadline}` : null });
  switch (moment) {
    case "opportunity_discovery": {
      const list = Array.isArray(payload.opportunities) ? (payload.opportunities as unknown[]).map(opp).filter((x): x is NonNullable<typeof x> => x !== null) : [];
      if (!list.length) return null;
      return { moment, headline: list.length === 1 ? "A member found an opportunity worth a look" : `A member found ${list.length} opportunities worth a look`, items: list.map(oppItem), sharedResult: null, basis: "Listings are from Providia's public, source-checked catalogue. Open each page to see what was verified and when." };
    }
    case "eligibility_insight": {
      const o = opp(payload.opportunity);
      if (!o) return null;
      return { moment, headline: "A member checked their eligibility", items: [oppItem(o)], sharedResult: chosen("verdict") ? `The member's own checker result: ${String(payload.verdict)}` : null, basis: "The checker result, when shown, was shared by the member. It is not a promise of selection and Providia has not verified it." };
    }
    case "readiness_diagnosis": {
      const r = typeof payload.role === "string" ? cat.role(payload.role) : null;
      if (!r) return null;
      return { moment, headline: "A member checked their readiness for a role", items: [{ label: r.name, href: null, detail: null }], sharedResult: chosen("band") ? `Readiness label from the member's own evidence: ${String(payload.band)}` : null, basis: "Readiness is computed from the member's recorded evidence against an authored role framework. It is not a prediction of being hired." };
    }
    case "learning_milestone": {
      const c = typeof payload.course === "string" ? cat.course(payload.course) : null;
      if (!c) return null;
      const verb = payload.milestone === "completed" ? "completed" : "started";
      return { moment, headline: `A member ${verb} a course`, items: [{ label: c.title, href: `/learn/${encodeURIComponent(String(payload.course))}`, detail: null }], sharedResult: null, basis: payload.milestone === "completed" ? "Providia verified this completion against its own records before the link was made." : "Providia verified the enrolment against its own records before the link was made." };
    }
    case "application_milestone": {
      const o = opp(payload.opportunity);
      if (!o) return null;
      return { moment, headline: "A member is applying", items: [oppItem(o)], sharedResult: chosen("status") ? `Application stage, shared by the member: ${String(payload.status)}` : null, basis: "Providia checked this application exists in the member's account before the link was made. It says nothing about the outcome." };
    }
  }
}
