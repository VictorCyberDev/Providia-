import { UTILITIES, type Utility } from "@/domain/partners/outreach";

/**
 * Lead qualification (admin outreach). Pure and deterministic: the same facts always give the same dossier.
 *
 * A provider is not worth contacting because it exists. It is a QUALIFIED lead only when ALL of these hold:
 *   reachable   an official partnership contact passes every existing outreach rule (verified domain, recorded origin, not suppressed, no cool-down)
 *   inventory   Providia lists at least one verified, open opportunity from the provider (so there is something real to show or to ask about)
 *   audience    at least one of those is open to our core audience (Nigeria)
 *   relationship nothing open, not suppressed, not declined within 180 days
 *   offer       a concrete utility we can substantiate from the facts (a feed, readiness resources, funding summary)
 *   value       an evidence score of at least QUALIFY_AT out of 100
 * Anything unknown is stated as a question, never guessed. Demand figures below the privacy floor are "unknown", not zero, and earn no points.
 * The dossier also carries the conversion plan (what we offer, what we ask, what counts as success, when we stop), so a person reviewing a
 * draft sees WHY this provider and WHAT the message is for. The database refuses a draft without a current qualified dossier.
 */
export const QUALIFY_AT = 55;
export const DOSSIER_VALID_DAYS = 14;
export const DECLINE_MEMORY_DAYS = 180;
export const DEMAND_FLOOR = 5;

export type Outcome = "none" | "no_response" | "replied" | "agreed" | "declined";
export type LeadState = "qualified" | "needs_research" | "not_now" | "not_a_fit";

export interface LeadFacts {
  /** ISO date the facts were gathered. */
  asOf: string;
  provider: { id: string; name: string };
  /** The best eligible partnership contact, with the first outreach blocker the database reports for it ("ok" when none). */
  contact: { id: number; kind: "email" | "form_url" | "phone"; blocker: string } | null;
  catalogue: { verifiedOpen: number; openToNigeria: number; closingWithin60d: number; lastVerified: string | null; programmes: number };
  /** What the provider has actually run: cycles recorded for its programmes, and the calendar years they cover. */
  history: { cycles: number; years: number[]; firstSeen: string | null };
  /** Providia-side interest in this provider's pages. null = below the privacy floor or not measurable (unknown, never zero). */
  demand: { days: number; visitorDays: number | null; saves: number | null; applyStarts: number | null };
  relationship: { priorOutreach: number; lastOutcome: Outcome; lastOutcomeAt: string | null; suppressed: boolean; openOutreach: boolean; widgetActive: boolean };
}

export interface EvidenceItem { key: string; label: string; value: string | number | boolean | null; source: string }
export interface Criterion { id: string; label: string; result: "pass" | "fail" | "unknown"; points: number; max: number; note: string }
export interface ConversionPlan {
  goal: string;
  ask: string;
  successSignal: string;
  followUp: { afterDays: number; max: number };
  stopWhen: string[];
  rationale: string;
}
export interface Dossier {
  providerId: string;
  providerName: string;
  contactId: number | null;
  state: LeadState;
  /** One line a person can read: why this state. */
  reason: string;
  score: number;
  criteria: Criterion[];
  evidence: EvidenceItem[];
  /** What is not known and would change the answer. */
  questions: string[];
  offer: Utility | null;
  conversion: ConversionPlan | null;
  asOf: string;
}

const daysBetween = (a: string, b: string) => Math.floor((Date.parse(b) - Date.parse(a)) / 86_400_000);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function chooseOffer(f: LeadFacts): Utility | null {
  const interest = (f.demand.visitorDays ?? 0) >= DEMAND_FLOOR || (f.demand.saves ?? 0) >= DEMAND_FLOOR || (f.demand.applyStarts ?? 0) >= DEMAND_FLOOR;
  if (f.catalogue.verifiedOpen >= 3) return "opportunity_feed";
  if (f.catalogue.closingWithin60d >= 1 && interest) return "readiness_resources";
  if (f.history.years.length >= 2 && f.catalogue.verifiedOpen >= 1) return "funding_intelligence";
  return null;
}

function plan(utility: Utility, f: LeadFacts): ConversionPlan {
  const c = f.catalogue;
  const d = f.demand;
  const interest = [d.visitorDays != null ? `${plural(d.visitorDays, "visitor-day")}` : null, d.saves != null ? `${plural(d.saves, "save")}` : null, d.applyStarts != null ? `${plural(d.applyStarts, "application start")}` : null].filter(Boolean).join(", ");
  const base = `Providia lists ${plural(c.verifiedOpen, "verified open opportunity", "verified open opportunities")} from ${f.provider.name}${c.lastVerified ? `, last checked ${c.lastVerified}` : ""}; ${c.openToNigeria} ${c.openToNigeria === 1 ? "is" : "are"} open to Nigerian applicants.`;
  const hist = f.history.years.length ? ` The provider has run its programmes across ${f.history.years.join(", ")} (${plural(f.history.cycles, "recorded cycle")}).` : "";
  const traffic = interest ? ` In the last ${d.days} days its pages drew ${interest} on Providia.` : "";
  const stop = ["They decline or reply \"no\" (suppress them).", "One follow-up has been sent and there is no reply.", "The contact stops passing the outreach rules (domain, suppression, cool-down)."];
  const followUp = { afterDays: 10, max: 1 };
  switch (utility) {
    case "opportunity_feed":
      return { goal: "The provider shows Providia's verified listings of its own programmes on its site.", ask: "Create a free read-only widget key and paste one snippet.", successSignal: "A widget key is active and loads at least once within 30 days.", followUp, stopWhen: stop, rationale: `${base}${hist}${traffic} A live, verified feed saves them keeping a list current and sends applicants to their official page.` };
    case "readiness_resources":
      return { goal: "The provider links its programme page to Providia's readiness checklist for applicants.", ask: "Add one link on the programme page.", successSignal: "Referral visits from the provider's domain are recorded.", followUp, stopWhen: stop, rationale: `${base}${hist}${traffic} Applicants are already preparing for a deadline inside 60 days, so a checklist helps them submit complete applications.` };
    default:
      return { goal: "The provider confirms or corrects the funding facts Providia shows for its programmes.", ask: "Reply with a confirmation or corrections.", successSignal: "A reply is recorded, or a correction is applied through the corrections process.", followUp, stopWhen: stop, rationale: `${base}${hist}${traffic} Their confirmation makes the funding summary more accurate for applicants and costs them one reply.` };
  }
}

export function qualify(f: LeadFacts): Dossier {
  const c = f.catalogue;
  const evidence: EvidenceItem[] = [
    { key: "verified_open", label: "Verified open opportunities listed", value: c.verifiedOpen, source: "catalogue" },
    { key: "open_to_nigeria", label: "Of those, open to Nigerian applicants", value: c.openToNigeria, source: "catalogue" },
    { key: "closing_60d", label: "Closing within 60 days", value: c.closingWithin60d, source: "catalogue" },
    { key: "last_verified", label: "Most recent verification", value: c.lastVerified, source: "catalogue" },
    { key: "cycles", label: "Recorded programme cycles", value: f.history.cycles, source: "opportunity_cycles" },
    { key: "years", label: "Years covered by those cycles", value: f.history.years.join(", ") || null, source: "opportunity_cycles" },
    { key: "visitor_days", label: `Visitor-days on its pages (${f.demand.days}d)`, value: f.demand.visitorDays, source: "analytics_events (hidden below 5)" },
    { key: "saves", label: `Saves (${f.demand.days}d)`, value: f.demand.saves, source: "analytics_events (hidden below 5)" },
    { key: "apply_starts", label: `Application starts (${f.demand.days}d)`, value: f.demand.applyStarts, source: "analytics_events (hidden below 5)" },
    { key: "prior_outreach", label: "Earlier outreach to this provider", value: f.relationship.priorOutreach, source: "growth_outreach" },
    { key: "last_outcome", label: "Outcome of the last outreach", value: f.relationship.lastOutcome, source: "growth_outreach" },
    { key: "contact_check", label: "Official contact check", value: f.contact ? f.contact.blocker : "no eligible partnership contact", source: "partners_provider_blockers" },
  ];

  const criteria: Criterion[] = [];
  const questions: string[] = [];
  const add = (x: Criterion) => criteria.push(x);

  // A cool-down is a wait, not a missing contact: the contact is fine, so it is judged under "relationship" below.
  const reachable = f.contact?.blocker === "ok" || f.contact?.blocker === "cooldown_active";
  add({ id: "reachable", label: "Official, rule-passing partnership contact", result: reachable ? "pass" : "fail", points: 0, max: 0, note: reachable ? `contact ${f.contact!.id} (${f.contact!.kind}) ${f.contact!.blocker === "ok" ? "passes every outreach rule" : "is usable once the cool-down ends"}` : f.contact ? `blocked: ${f.contact.blocker}` : "no partnership contact recorded" });
  const inventory = c.verifiedOpen >= 1;
  add({ id: "inventory", label: "Something real to show: a verified open opportunity", result: inventory ? "pass" : "fail", points: Math.min(c.verifiedOpen, 5) * 4, max: 20, note: `${c.verifiedOpen} verified open` });
  const audience = c.openToNigeria >= 1;
  add({ id: "audience", label: "Serves our core audience (open to Nigerian applicants)", result: audience ? "pass" : "fail", points: Math.min(c.openToNigeria, 4) * 4, max: 16, note: `${c.openToNigeria} open to Nigeria` });

  const age = c.lastVerified ? daysBetween(c.lastVerified, f.asOf) : null;
  add({ id: "fresh", label: "Facts checked recently", result: age == null ? "unknown" : age <= 30 ? "pass" : "fail", points: age == null ? 0 : age <= 14 ? 15 : age <= 30 ? 8 : 0, max: 15, note: age == null ? "never verified" : `${age} days since the last check` });

  const dv = f.demand.visitorDays;
  const demandKnown = dv != null || f.demand.saves != null || f.demand.applyStarts != null;
  const dPts = Math.min(25, (dv == null ? 0 : dv >= 50 ? 14 : dv >= 20 ? 10 : dv >= DEMAND_FLOOR ? 6 : 0) + ((f.demand.saves ?? 0) >= DEMAND_FLOOR ? 6 : 0) + ((f.demand.applyStarts ?? 0) >= DEMAND_FLOOR ? 5 : 0));
  add({ id: "demand", label: "Applicants on Providia are interested in its programmes", result: demandKnown ? (dPts > 0 ? "pass" : "fail") : "unknown", points: dPts, max: 25, note: demandKnown ? `${dv ?? "hidden"} visitor-days, ${f.demand.saves ?? "hidden"} saves, ${f.demand.applyStarts ?? "hidden"} application starts` : "too few visits to report (below the privacy floor)" });
  if (!demandKnown) questions.push("Interest in this provider's pages is below the privacy floor of 5, so demand is unknown. Wait for more traffic before contacting.");

  const years = f.history.years.length;
  add({ id: "history", label: "Track record: the provider has run these programmes before", result: years >= 2 ? "pass" : years === 1 ? "unknown" : "fail", points: years >= 3 ? 12 : years === 2 ? 8 : years === 1 ? 3 : 0, max: 12, note: years ? `${plural(f.history.cycles, "cycle")} across ${f.history.years.join(", ")}` : "no recorded cycles" });
  add({ id: "timely", label: "A deadline is approaching, so help is useful now", result: c.closingWithin60d >= 1 ? "pass" : "fail", points: c.closingWithin60d >= 1 ? 7 : 0, max: 7, note: `${c.closingWithin60d} closing within 60 days` });
  const warm = f.relationship.lastOutcome === "replied" || f.relationship.lastOutcome === "agreed";
  add({ id: "warmth", label: "Prior positive contact", result: warm ? "pass" : "unknown", points: warm ? 5 : 0, max: 5, note: warm ? `last outreach: ${f.relationship.lastOutcome}` : "no prior positive contact" });

  const declinedRecently = f.relationship.lastOutcome === "declined" && f.relationship.lastOutcomeAt != null && daysBetween(f.relationship.lastOutcomeAt, f.asOf) < DECLINE_MEMORY_DAYS;
  const relationshipBlock = f.relationship.suppressed ? "suppressed" : declinedRecently ? "declined within 180 days" : null;
  const waiting = f.relationship.openOutreach ? "an outreach is already open" : f.contact?.blocker === "cooldown_active" ? "cool-down after the last send" : null;
  add({ id: "relationship", label: "No reason to leave them alone", result: relationshipBlock ? "fail" : waiting ? "unknown" : "pass", points: 0, max: 0, note: relationshipBlock ?? waiting ?? "nothing open, not suppressed, no recent decline" });

  const score = criteria.reduce((s, x) => s + x.points, 0);
  const offer = inventory && audience ? chooseOffer(f) : null;
  add({ id: "offer", label: "A concrete offer we can substantiate", result: offer ? "pass" : "fail", points: 0, max: 0, note: offer ? `offer: ${offer}` : "no utility is supported by these facts" });

  const finish = (state: LeadState, reason: string): Dossier => ({
    providerId: f.provider.id, providerName: f.provider.name, contactId: f.contact?.id ?? null, state, reason, score, criteria, evidence, questions,
    offer: state === "qualified" ? offer : null, conversion: state === "qualified" && offer ? plan(offer, f) : null, asOf: f.asOf,
  });

  if (relationshipBlock) return finish("not_a_fit", `Do not contact: ${relationshipBlock}.`);
  if (!inventory && f.history.years.length >= 2) {
    questions.push(`Nothing is open now. Check again when the next ${f.provider.name} cycle opens.`);
    return finish("not_now", "No verified open opportunity right now, but the provider runs these programmes repeatedly.");
  }
  if (!inventory) return finish("not_a_fit", "Providia lists nothing verified and open from this provider, so there is nothing real to offer or ask about.");
  if (!audience) return finish("not_a_fit", "None of its open opportunities is open to Nigerian applicants, our core audience.");
  if (!reachable) {
    questions.push(f.contact ? `The contact is blocked (${f.contact.blocker}). Resolve it through the source network before any outreach.` : "No official partnership contact is recorded. Find one on the provider's own website or ask the provider to submit one.");
    return finish("needs_research", f.contact ? `Contact not usable yet: ${f.contact.blocker}.` : "No official partnership contact is recorded.");
  }
  if (waiting) return finish("not_now", `Wait: ${waiting}.`);
  if (!offer) {
    questions.push("No offer is supported yet: it needs three or more verified open opportunities, or a deadline within 60 days with measurable interest, or two or more years of history.");
    return finish("not_now", "No concrete offer is supported by the facts yet.");
  }
  if (score < QUALIFY_AT) {
    questions.push(`The evidence score is ${score} out of 100; qualification needs ${QUALIFY_AT}. More verified listings, fresher checks or measurable interest would raise it.`);
    return finish("not_now", `Evidence score ${score} is below ${QUALIFY_AT}.`);
  }
  return finish("qualified", `Qualified: score ${score}, offer ${offer}.`);
}

export const isKnownUtility = (u: string): u is Utility => (UTILITIES as readonly string[]).includes(u);

/** A dossier may be used to draft only while it is qualified and recent. */
export function dossierUsable(d: { state: string; assessedAt: string }, now: string): boolean {
  return d.state === "qualified" && daysBetween(d.assessedAt, now) < DOSSIER_VALID_DAYS;
}
