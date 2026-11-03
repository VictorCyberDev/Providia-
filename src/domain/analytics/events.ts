/**
 * Product analytics vocabulary and its privacy rules. Pure: no network, no storage.
 * Properties are COARSE product facts (enums, small numbers, booleans). Anything that could identify a person
 * or reveal a document is dropped before it leaves the device.
 */
export const PRODUCT_EVENTS = [
  "signup_started", "signup_completed", "education_country_confirmed", "education_level_set", "field_set", "first_matches_rendered",
  "match_opened", "eligibility_viewed", "profile_requirement_requested", "profile_requirement_completed", "match_confidence_changed",
  "scholarship_saved", "application_started", "application_viewed", "requirement_viewed", "requirement_started", "requirement_completed", "document_added",
  "application_ready", "application_submitted", "session_returned", "notification_opened", "upgrade_viewed", "plus_started",
] as const;
export type ProductEvent = (typeof PRODUCT_EVENTS)[number];

export const isProductEvent = (n: string): n is ProductEvent => (PRODUCT_EVENTS as readonly string[]).includes(n);

/** Keys that are always dropped, whatever their value. */
const FORBIDDEN_KEY = /(name|email|phone|mobile|passport|address|dob|birth|token|password|iban|account|bank|exam_?no|reg(istration)?|index_?number|content|text|body|file|url|ip)/i;
/** Values that look like personal data even under an innocent key. */
const PII_VALUE = /([\w.+-]+@[\w-]+\.[\w.]+)|(\+?\d[\d\s().-]{8,}\d)/;

export type SafeProps = Record<string, string | number | boolean>;

export function scrubProperties(props: Record<string, unknown> | undefined): SafeProps {
  const out: SafeProps = {};
  if (!props) return out;
  for (const [k, v] of Object.entries(props)) {
    if (FORBIDDEN_KEY.test(k)) continue;
    if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) out[k] = v;
    else if (typeof v === "string") {
      const s = v.trim().slice(0, 40);
      if (s && !PII_VALUE.test(s)) out[k] = s;
    }
  }
  return out;
}

/**
 * Two tiers. ESSENTIAL events are the minimum needed to know whether core workflows work (activation, reliability, return):
 * internal account id + event name + time + coarse dimensions, nothing else. Everything else is OPTIONAL analytics and needs the
 * person's own choice. Whether essential events may be recorded without that choice is a privacy/legal decision this code does
 * not make: it is OFF until NEXT_PUBLIC_ESSENTIAL_TELEMETRY=on is set deliberately (docs/analytics-privacy.md).
 */
export const ESSENTIAL_EVENTS: readonly ProductEvent[] = [
  "signup_completed", "education_country_confirmed", "education_level_set", "field_set", "first_matches_rendered", "match_opened",
  "scholarship_saved", "application_started", "requirement_completed", "document_added", "application_ready", "application_submitted", "session_returned",
];
export type EventTier = "essential" | "optional";
export const tierOf = (n: ProductEvent): EventTier => ((ESSENTIAL_EVENTS as readonly string[]).includes(n) ? "essential" : "optional");

/** Account-linked recording is allowed when the person opted in, or the event is essential AND essential telemetry is enabled. */
export function mayRecordLinked(name: ProductEvent, o: { consent: boolean; essentialEnabled: boolean }): boolean {
  return o.consent || (o.essentialEnabled && tierOf(name) === "essential");
}

/** Essential events carry only these coarse keys. */
export const ESSENTIAL_PROP_KEYS = ["method", "level", "source", "type", "step", "system", "count", "found", "strong", "from", "to"] as const;
export function essentialProps(p: SafeProps): SafeProps {
  return Object.fromEntries(Object.entries(p).filter(([k]) => (ESSENTIAL_PROP_KEYS as readonly string[]).includes(k)));
}

/** Events that mark a milestone and must fire at most once per account (the caller persists the set). */
export const ONCE_PER_ACCOUNT: readonly ProductEvent[] = ["signup_completed", "first_matches_rendered", "education_country_confirmed", "education_level_set", "field_set", "plus_started"];

export function shouldFire(name: ProductEvent, alreadyFired: ReadonlySet<string>): boolean {
  return !(ONCE_PER_ACCOUNT as readonly string[]).includes(name) || !alreadyFired.has(name);
}

/** Activation is NOT signup. Early: saw personalised results and saved one. Deep: started an application. */
export type ActivationStage = "none" | "early" | "deep";

export function activationStage(fired: ReadonlySet<string>): ActivationStage {
  if (fired.has("application_started")) return "deep";
  if (fired.has("first_matches_rendered") && fired.has("scholarship_saved")) return "early";
  return "none";
}

/**
 * North star: Qualified Opportunity Activation. In the first meaningful session a new account
 * (1) saw personalised results, (2) opened a relevant opportunity, (3) saved or started it.
 */
export function qualifiedOpportunityActivation(sessionEvents: readonly string[]): boolean {
  const s = new Set(sessionEvents);
  return s.has("first_matches_rendered") && s.has("match_opened") && (s.has("scholarship_saved") || s.has("application_started"));
}

/** D1/D3/D7/D30: did the account come back on day N after signup (whole days, UTC)? */
export const RETENTION_DAYS = [1, 3, 7, 30] as const;
export function retainedOnDay(signupAt: number, visitDays: readonly string[], n: number): boolean {
  const day0 = Date.UTC(...(ymd(signupAt)));
  return visitDays.some((d) => Math.round((Date.parse(`${d}T00:00:00Z`) - day0) / 86_400_000) === n);
}
const ymd = (ms: number): [number, number, number] => {
  const d = new Date(ms);
  return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
};

/* ── Return attribution ── */

export const RETURN_SOURCES = ["email", "push", "ambassador", "referral", "direct", "saved_deadline", "new_match"] as const;
export type ReturnSource = (typeof RETURN_SOURCES)[number];
export const RETURN_PARAM = "pv_return";

export function parseReturnSource(search: string | URLSearchParams): ReturnSource {
  const sp = typeof search === "string" ? new URLSearchParams(search) : search;
  const v = (sp.get(RETURN_PARAM) ?? "").toLowerCase();
  if (v === "deadline") return "saved_deadline";
  return (RETURN_SOURCES as readonly string[]).includes(v) ? (v as ReturnSource) : "direct";
}

/** Add return attribution to a same-site link (e.g. in an email). Leaves external links alone. */
export function withReturnSource(href: string, source: Exclude<ReturnSource, "direct">): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const [path, hash] = href.split("#");
  const sep = path!.includes("?") ? "&" : "?";
  return `${path}${sep}${RETURN_PARAM}=${source}${hash ? `#${hash}` : ""}`;
}
