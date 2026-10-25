import type { CareerFramework } from "@/domain/career/types";
import type { LearningPath } from "@/domain/learn/path";
import type { Opportunity, VerifiedField } from "@/data/types";
import { factFingerprint } from "./tokens";
import type { FactSnapshot } from "./types";

/**
 * Fact snapshots (M20): the only things an asset may be built from. Each is derived from a record someone actually made:
 * a per-field verification check on a listing, a recorded change, an authored framework entry, a course, a path, a simulation.
 * Nothing here estimates, infers or fills a gap. A field that was not confirmed produces NO fact, so no claim can rest on it.
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ISO = /^\d{4}-\d{2}-\d{2}/;

/** "2026-11-09" -> "9 November 2026". Deterministic, locale independent. */
export function displayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export const isoDay = (v: string | null | undefined): string | null => (v && ISO.test(v) ? v.slice(0, 10) : null);

function make(f: Omit<FactSnapshot, "fingerprint">): FactSnapshot {
  return { ...f, fingerprint: factFingerprint(f.ref, f.value, f.checkedAt) };
}

export const programmeSlugOf = (o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string => o.domain?.programmeSlug ?? o.slug;
export const programmePath = (o: Pick<Opportunity, "slug"> & { domain?: { programmeSlug: string } }): string => `/opportunities/${programmeSlugOf(o)}`;

export const factRef = (cycleId: string, field: string) => `fact:${cycleId}:${field}`;
export const changeRef = (cycleId: string, field: string, when: string) => `change:${cycleId}.${field}.${when}`;

export const FIELD_LABEL: Record<VerifiedField, string> = {
  officialSource: "official source",
  applicationPortal: "application portal",
  deadline: "deadline",
  funding: "funding",
  eligibility: "eligibility",
  provider: "provider",
};

const eligibilityText = (o: Opportunity) =>
  o.eligibility.note?.trim() || (o.eligibility.countries === "any" ? "Open to applicants from any country" : `Open to applicants from ${o.eligibility.countries.join(", ")}`);

/**
 * The confirmed facts of a listing. Only fields whose verification status is `confirmed` with a check date become facts, and the
 * listing must not be a scam warning. `verified` is the existence fact "Providia confirmed this listing on <lastVerified>".
 */
export function opportunityFacts(o: Opportunity): FactSnapshot[] {
  if (o.trust === "warning") return [];
  const out: FactSnapshot[] = [];
  const path = programmePath(o);
  const check = (field: VerifiedField) => {
    const c = o.verification?.[field];
    return c && c.status === "confirmed" && isoDay(c.checkedAt) ? c : null;
  };
  const base = { kind: "opportunity_fact" as const, cycleId: o.id, path };
  const put = (field: VerifiedField, label: string, value: string, display: string) => {
    const c = check(field);
    if (!c) return;
    out.push(make({ ...base, ref: factRef(o.id, field), label, value, display, checkedAt: isoDay(c.checkedAt), sourceUrl: c.source && c.source.startsWith("https://") ? c.source : o.officialUrl.startsWith("https://") ? o.officialUrl : null }));
  };
  put("deadline", "Deadline", o.deadline, displayDate(o.deadline));
  put("funding", "Funding", `${o.funding}|${o.amountText}`, o.amountText);
  put("eligibility", "Eligibility", JSON.stringify([o.eligibility.countries, o.eligibility.note ?? null]), eligibilityText(o));
  put("provider", "Organiser", o.provider, o.provider);
  put("officialSource", "Official page", o.officialUrl, o.officialUrl);
  const verifiedOn = isoDay(o.lastVerified);
  if (o.trust === "verified" && verifiedOn) {
    out.push(make({ ...base, ref: factRef(o.id, "listing"), label: "Listing", value: `${o.id}|${o.title}`, display: o.title, checkedAt: verifiedOn, sourceUrl: o.officialUrl.startsWith("https://") ? o.officialUrl : null }));
    const confirmed = o.requirements.filter((r) => r.status === "confirmed");
    if (confirmed.length) {
      out.push(make({ ...base, ref: factRef(o.id, "requirements"), label: "Confirmed requirements", value: JSON.stringify({ confirmed: confirmed.map((r) => [r.doc, r.label]), unconfirmedCount: o.requirements.length - confirmed.length }), display: `${confirmed.length} confirmed requirement${confirmed.length === 1 ? "" : "s"}`, checkedAt: verifiedOn, sourceUrl: o.officialUrl.startsWith("https://") ? o.officialUrl : null }));
    }
    out.push(make({ ...base, ref: factRef(o.id, "verified"), label: "Checked", value: verifiedOn, display: displayDate(verifiedOn), checkedAt: verifiedOn, sourceUrl: o.officialUrl.startsWith("https://") ? o.officialUrl : null }));
  }
  return out;
}

/** A recorded change: the check for a field has status `changed` and a date. Never inferred from two values. */
export function changeFacts(o: Opportunity): Array<{ field: VerifiedField; when: string; fact: FactSnapshot }> {
  if (o.trust === "warning" || !o.verification) return [];
  const out: Array<{ field: VerifiedField; when: string; fact: FactSnapshot }> = [];
  for (const field of Object.keys(o.verification).sort() as VerifiedField[]) {
    const c = o.verification[field];
    const when = isoDay(c.checkedAt);
    if (c.status !== "changed" || !when) continue;
    out.push({
      field,
      when,
      fact: make({
        kind: "change_event",
        ref: changeRef(o.id, field, when),
        label: `${FIELD_LABEL[field][0].toUpperCase()}${FIELD_LABEL[field].slice(1)} changed`,
        // the recorded evidence text travels inside the fact, so a row quoting it is traceable to it (and a changed note changes the fingerprint)
        value: JSON.stringify([field, when, c.evidence?.trim() || null]),
        display: displayDate(when),
        checkedAt: when,
        sourceUrl: c.source && c.source.startsWith("https://") ? c.source : o.officialUrl.startsWith("https://") ? o.officialUrl : null,
        cycleId: o.id,
        path: programmePath(o),
      }),
    });
  }
  return out;
}

export const skillRef = (id: string) => `career:skill:${id}`;
export const roleRef = (id: string) => `career:role:${id}`;
export const courseRef = (slug: string) => `course:${slug}`;
export const pathRef = (id: string) => `path:${id}`;
export const simRef = (id: string) => `sim:${id}`;
export const demandRef = (id: string) => `demand:${id}`;

export function skillFact(fw: CareerFramework, skillId: string): FactSnapshot | null {
  const s = fw.skills.find((x) => x.id === skillId);
  if (!s) return null;
  return make({ kind: "career_framework", ref: skillRef(s.id), label: "Skill", value: JSON.stringify([s.name, s.summary, s.competency, fw.info.version]), display: s.name, checkedAt: isoDay(fw.info.reviewedOn), sourceUrl: null });
}

export function roleFact(fw: CareerFramework, roleId: string): FactSnapshot | null {
  const r = fw.roles.find((x) => x.id === roleId);
  if (!r) return null;
  return make({ kind: "career_framework", ref: roleRef(r.id), label: "Role", value: JSON.stringify([r.name, r.summary, r.requirements.map((q) => [q.skill, q.importance, q.target, q.why]), fw.info.version]), display: r.name, checkedAt: isoDay(fw.info.reviewedOn), sourceUrl: null });
}

export interface CourseLite {
  slug: string;
  version: string;
  title: string;
  estimatedHours: number;
  lastReviewed: string;
  level: string;
  skills: Array<{ skill: string; upTo: string }>;
}
export function courseFact(c: CourseLite): FactSnapshot {
  return make({ kind: "course", ref: courseRef(c.slug), label: "Course", value: JSON.stringify([c.slug, c.version, c.title, c.estimatedHours, c.level, c.skills.map((s) => [s.skill, s.upTo])]), display: c.title, checkedAt: isoDay(c.lastReviewed), sourceUrl: null, path: `/learn/${c.slug}` });
}

export function pathFact(p: Pick<LearningPath, "id" | "title" | "summary" | "steps">, reviewedOn: string | null): FactSnapshot {
  return make({ kind: "path", ref: pathRef(p.id), label: "Learning path", value: JSON.stringify([p.id, p.title, p.summary, p.steps.map((s) => [s.course, s.optional ?? false, s.milestone ?? null])]), display: p.title, checkedAt: reviewedOn, sourceUrl: null });
}

export interface SimulationLite {
  id: string;
  version: string;
  title: string;
  summary: string;
  syntheticNotice: string;
  estimatedMinutes: number;
  skills: string[];
}
export function simulationFact(s: SimulationLite): FactSnapshot {
  return make({ kind: "simulation", ref: simRef(s.id), label: "Work simulation", value: JSON.stringify([s.id, s.version, s.title, s.summary, s.syntheticNotice, s.estimatedMinutes, s.skills]), display: s.title, checkedAt: null, sourceUrl: null, path: `/app/proof/simulations/${s.id}` });
}

export interface DemandLite {
  id: string;
  /** What the demand is about, as PUBLIC subject text (a role or skill name from the framework). Never what people typed. */
  subject: string;
}
/**
 * Demand shows what people ask. It is a fact about demand only, never evidence that anything is true, and it carries no user-derived
 * text: only the id of the (k-anonymous) demand object and the public subject it was matched to.
 */
export function demandFact(d: DemandLite): FactSnapshot {
  return make({ kind: "demand_object", ref: demandRef(d.id), label: "Question people ask", value: JSON.stringify([d.id, d.subject]), display: d.subject, checkedAt: null, sourceUrl: null });
}

export { make as makeFact };
