import { skillState, levelLabel } from "../career/evidence";
import { levelRank, type EvidenceKind, type EvidenceRecord, type Level as EvidenceLevel } from "../career/types";
import { countryName } from "@/data";
import type { IntelProfile } from "@/lib/intel/profile";
import { decideEligibility } from "@/lib/intel/eligibility";
import { assessMatch } from "@/lib/intel/match";
import { assessPriority } from "@/lib/intel/priority";
import { listingVerification } from "@/lib/intel/verification";
import type { EligibilityResult, EligibilityRule, FactorValue, FitBand, PriorityBand, ReadinessResult, Source } from "@/lib/intel/types";
import { careerLifecycle, hasDeadline, isOpenState, lifecycleLabel, type CareerLifecycle, type CareerOpportunity } from "./opportunity";
import { skillsOf } from "./requirements";
import { isKnown, LANGUAGE_LEVELS, type CareerRequirements, type LaunchFacts, type LaunchPrefs, type SkillRequirement, type StudyLevel } from "./types";

/**
 * Deterministic, explainable career matching. It never produces a probability of being hired or shortlisted: every
 * dimension is a separate, reasoned result, and unknown stays unknown.
 *
 * Reuse, not copy: country, study level, CGPA and conditions come from M7 (src/lib/intel/eligibility.ts); the tri-state decision
 * and its evidence gating are M7's `decideEligibility`, applied to M7's rules plus the career hard requirements below; preference
 * alignment is M7's `fit`; priority is M7's `assessPriority`; readiness is M7's `assessReadiness` result, passed in.
 */
export interface CareerProfile {
  intel: IntelProfile;
  facts: LaunchFacts;
  prefs: LaunchPrefs;
  evidence: EvidenceRecord[];
}

export interface Reason {
  text: string;
  source: Source;
}

export type QualificationState = "qualified" | "almost" | "not-yet" | "unknown";
export type SkillStatus = "met" | "building" | "claimed-only" | "no-evidence";

export interface SkillAssessment {
  skill: string;
  name: string;
  strength: SkillRequirement["strength"];
  required: EvidenceLevel;
  level: EvidenceLevel;
  status: SkillStatus;
  reason: string;
  evidenceKinds: EvidenceKind[];
  /** Whole levels between the learner's evidence and the requirement (0 when met). */
  gap: number;
}

export interface QualificationResult {
  state: QualificationState;
  /** Whether the official source stated any skill requirements at all. */
  stated: boolean;
  hard: SkillAssessment[];
  preferred: SkillAssessment[];
  reasons: string[];
}

export interface DemonstratedResult {
  /** Required skills (hard or preferred) the learner has demonstrated or validated. */
  skills: Array<{ skill: string; name: string; level: EvidenceLevel }>;
  hardDemonstrated: number;
  hardTotal: number | null;
}

export interface PreferenceFactor {
  key: "work-mode" | "paid" | "goal" | "destination" | "funding" | "field";
  label: string;
  value: FactorValue;
  reason: string;
  source: Source;
}
export interface PreferenceResult {
  band: FitBand;
  factors: PreferenceFactor[];
}

export interface ReadinessSummary {
  /** False when the official page lists no requirements Providia could record: readiness is then unknown, not complete. */
  known: boolean;
  covered: number;
  total: number;
  missing: string[];
  inProgress: string[];
  uncertain: string[];
}

export interface LaunchPriority {
  band: PriorityBand;
  reasons: string[];
  daysLeft: number | null;
  /** Internal ordering tuple, lower first. Not shown to learners. */
  order: readonly number[];
}

export type LaunchBucket = "qualified-now" | "almost-there" | "not-yet" | "requirements-unknown" | "not-eligible" | "not-open";

export interface CareerMatch {
  id: string;
  kind: CareerOpportunity["kind"];
  lifecycle: { state: CareerLifecycle; open: boolean; label: string };
  eligibility: EligibilityResult & { reasons: Reason[] };
  qualification: QualificationResult;
  demonstrated: DemonstratedResult;
  preferences: PreferenceResult;
  readiness: ReadinessSummary | null;
  priority: LaunchPriority | null;
  bucket: LaunchBucket;
}

/* ---------------- eligibility: career hard requirements ---------------- */

const rule = (dimension: EligibilityRule["dimension"], state: EligibilityRule["state"], reason: string, source: Source): EligibilityRule => ({ dimension, state, reason, source });
const STUDY_RANK: Record<"none" | StudyLevel, number> = { none: 0, secondary: 1, undergraduate: 2, postgraduate: 3 };
const STUDY_NAME: Record<"none" | StudyLevel, string> = { none: "no degree", secondary: "secondary school", undergraduate: "an undergraduate degree", postgraduate: "a postgraduate degree" };
const places = (cs: string[]) => cs.map((c) => countryName(c)).join(", ");

/** Work authorization, location, language, degree and experience, each tri-state against what the learner said. */
export function careerRules(req: CareerRequirements, p: Pick<CareerProfile, "intel" | "facts">): EligibilityRule[] {
  const out: EligibilityRule[] = [];

  // Work authorization
  const wa = req.workAuthorization;
  if (!isKnown(wa)) out.push(rule("work-authorization", "cannot-tell", "The official page doesn’t state work-authorization requirements", "official-source"));
  else if (wa.value.mode === "unrestricted") out.push(rule("work-authorization", "eligible", "No work-authorization restriction is stated", "official-source"));
  else if (wa.value.mode === "sponsorship_offered") out.push(rule("work-authorization", "eligible", "The provider says it offers sponsorship, so you need not already hold the right to work", "official-source"));
  else if (p.facts.rightToWork === null) out.push(rule("work-authorization", "cannot-tell", `Needs the right to work in ${places(wa.value.countries)}; say where you hold it`, "your-profile"));
  else if (p.facts.rightToWork.some((c) => wa.value.countries.includes(c))) out.push(rule("work-authorization", "eligible", `You hold the right to work in ${places(p.facts.rightToWork.filter((c) => wa.value.countries.includes(c)))}`, "official-source"));
  else out.push(rule("work-authorization", "not-eligible", `Needs the right to work in ${places(wa.value.countries)}, which isn’t among yours`, "official-source"));

  // Location
  const loc = req.location;
  if (!isKnown(loc)) out.push(rule("location", "cannot-tell", "The official page doesn’t state where the work is done", "official-source"));
  else if (loc.value.mode === "remote" && !loc.value.countries.length) out.push(rule("location", "eligible", "Remote, with no country restriction stated", "official-source"));
  else if (!p.intel.country) out.push(rule("location", "cannot-tell", "Add your country to check the location", "your-profile"));
  else if (loc.value.countries.includes(p.intel.country)) out.push(rule("location", "eligible", `Based in ${countryName(p.intel.country)}, which the location allows`, "official-source"));
  else if (loc.value.mode !== "remote" && p.facts.willingToRelocate === true) out.push(rule("location", "eligible", `The work is in ${places(loc.value.countries)} and you said you would relocate`, "official-source"));
  else if (loc.value.mode !== "remote" && p.facts.willingToRelocate === null) out.push(rule("location", "cannot-tell", `The work is in ${places(loc.value.countries)}; say whether you would relocate`, "your-profile"));
  else out.push(rule("location", "not-eligible", `${loc.value.mode === "remote" ? "Remote, but only from" : "The work is in"} ${places(loc.value.countries)}, not ${countryName(p.intel.country)}`, "official-source"));

  // Languages
  const lang = req.languages;
  if (!isKnown(lang)) out.push(rule("language", "cannot-tell", "The official page doesn’t state language requirements", "official-source"));
  else if (!lang.value.length) out.push(rule("language", "eligible", "No language requirement stated", "official-source"));
  else if (p.facts.languages === null) out.push(rule("language", "cannot-tell", `Needs ${lang.value.map((l) => l.language).join(", ")}; add your languages`, "your-profile"));
  else {
    const failing: string[] = [];
    const unsure: string[] = [];
    for (const need of lang.value) {
      const have = p.facts.languages.find((l) => l.language === need.language);
      if (!have) failing.push(`${need.language} isn’t one of yours`);
      else if (need.level && !have.level) unsure.push(`${need.language}: say your level, ${need.level} is asked for`);
      else if (need.level && have.level && LANGUAGE_LEVELS.indexOf(have.level) < LANGUAGE_LEVELS.indexOf(need.level)) failing.push(`${need.language} is asked for at ${need.level}, you listed ${have.level}`);
    }
    if (failing.length) out.push(rule("language", "not-eligible", failing.join("; "), "official-source"));
    else if (unsure.length) out.push(rule("language", "cannot-tell", unsure.join("; "), "your-profile"));
    else out.push(rule("language", "eligible", "You meet the stated language requirements", "official-source"));
  }

  // Degree
  const deg = req.degree;
  if (!isKnown(deg)) out.push(rule("degree", "cannot-tell", "The official page doesn’t state a degree requirement", "official-source"));
  else if (deg.value.minLevel === "none") out.push(rule("degree", "eligible", "No degree is required", "official-source"));
  else {
    const need = STUDY_RANK[deg.value.minLevel];
    const done = p.facts.completedDegree === null ? null : STUDY_RANK[p.facts.completedDegree];
    const enrolled = deg.value.status === "enrolled_or_completed" && p.intel.level ? STUDY_RANK[p.intel.level] : null;
    if ((done !== null && done >= need) || (enrolled !== null && enrolled >= need)) out.push(rule("degree", "eligible", `Meets the ${STUDY_NAME[deg.value.minLevel]} requirement`, "official-source"));
    else if (done === null && (deg.value.status === "completed" || enrolled === null)) out.push(rule("degree", "cannot-tell", `Needs ${deg.value.status === "completed" ? "a completed" : "an enrolled or completed"} ${STUDY_NAME[deg.value.minLevel].replace(/^an? /, "")}; say what you have completed`, "your-profile"));
    else out.push(rule("degree", "not-eligible", `Needs ${STUDY_NAME[deg.value.minLevel]}${deg.value.status === "completed" ? " already completed" : " completed or in progress"}`, "official-source"));
  }

  // Experience
  const exp = req.experience;
  if (!isKnown(exp)) out.push(rule("experience", "cannot-tell", "The official page doesn’t state an experience requirement", "official-source"));
  else if (exp.value.minMonths === 0) out.push(rule("experience", "eligible", "No prior experience required", "official-source"));
  else if (p.facts.experienceMonths === null) out.push(rule("experience", "cannot-tell", `Needs ${months(exp.value.minMonths)} of experience; add yours`, "your-profile"));
  else if (p.facts.experienceMonths >= exp.value.minMonths) out.push(rule("experience", "eligible", `Your ${months(p.facts.experienceMonths)} meets the ${months(exp.value.minMonths)} asked for`, "official-source"));
  else out.push(rule("experience", "not-eligible", `Needs ${months(exp.value.minMonths)}; you have ${months(p.facts.experienceMonths)}`, "official-source"));
  return out;
}

const months = (n: number) => (n % 12 === 0 && n >= 12 ? `${n / 12} year${n === 12 ? "" : "s"}` : `${n} month${n === 1 ? "" : "s"}`);

/* ---------------- qualification: skills against evidence ---------------- */

function assessSkill(req: SkillRequirement, evidence: EvidenceRecord[], name: (id: string) => string): SkillAssessment {
  const st = skillState(req.skill, evidence);
  const need = levelLabel(req.level).toLowerCase();
  const gap = Math.max(0, levelRank(req.level) - levelRank(st.level));
  let status: SkillStatus;
  let reason: string;
  if (gap === 0) {
    status = "met";
    reason = `Your evidence reaches ${levelLabel(st.level).toLowerCase()}, which meets the ${need} asked for.`;
  } else if (st.level === "unknown") {
    status = "no-evidence";
    reason = `No evidence yet. ${need[0]!.toUpperCase()}${need.slice(1)} is asked for.`;
  } else if (st.selfDeclaredOnly) {
    status = "claimed-only";
    reason = `Only your own claim so far. ${need[0]!.toUpperCase()}${need.slice(1)} is asked for, which needs assessed or demonstrated work.`;
  } else {
    status = "building";
    reason = `Currently ${levelLabel(st.level).toLowerCase()}; ${need} is asked for.`;
  }
  return { skill: req.skill, name: name(req.skill), strength: req.strength, required: req.level, level: st.level, status, reason, evidenceKinds: st.kinds, gap };
}

/**
 * Qualification fit: the skills the opportunity states, against the learner's evidence levels (career domain rules).
 *   qualified  every must-have skill is met (including: the source states no must-have skills)
 *   almost     every unmet must-have is real evidence (not only a claim) within one level of the requirement
 *   not-yet    anything else
 *   unknown    the source does not state skills: never "qualified"
 * Preferred skills are reported but never change the state.
 */
export function assessQualification(req: CareerRequirements, evidence: EvidenceRecord[], name: (id: string) => string = (id) => id): QualificationResult {
  const { stated, hard, preferred } = skillsOf(req);
  if (!stated) {
    return { state: "unknown", stated: false, hard: [], preferred: [], reasons: ["The official page doesn’t state skill requirements, so qualification can’t be judged. Providia won’t guess them."] };
  }
  const h = hard.map((s) => assessSkill(s, evidence, name));
  const pr = preferred.map((s) => assessSkill(s, evidence, name));
  const unmet = h.filter((s) => s.status !== "met");
  let state: QualificationState;
  if (!unmet.length) state = "qualified";
  else if (unmet.every((s) => s.status === "building" && s.gap <= 1)) state = "almost";
  else state = "not-yet";

  const reasons: string[] = [];
  if (!h.length) reasons.push("The official page lists no must-have skills.");
  else reasons.push(`${h.length - unmet.length} of ${h.length} must-have skill${h.length === 1 ? " is" : "s are"} met by your evidence.`);
  for (const s of unmet) reasons.push(`${s.name}: ${s.reason}`);
  if (pr.length) reasons.push(`${pr.filter((s) => s.status === "met").length} of ${pr.length} preferred skill${pr.length === 1 ? "" : "s"} met. Preferred skills never block an application.`);
  return { state, stated: true, hard: h, preferred: pr, reasons };
}

export function assessDemonstrated(q: QualificationResult): DemonstratedResult {
  const all = [...q.hard, ...q.preferred];
  const shown = all.filter((s) => levelRank(s.level) >= levelRank("demonstrated")).map((s) => ({ skill: s.skill, name: s.name, level: s.level }));
  return { skills: shown, hardDemonstrated: q.hard.filter((s) => levelRank(s.level) >= levelRank("demonstrated")).length, hardTotal: q.stated ? q.hard.length : null };
}

/* ---------------- preferences ---------------- */

function preferenceFactors(c: CareerOpportunity, prefs: LaunchPrefs): PreferenceFactor[] {
  const out: PreferenceFactor[] = [];
  const loc = c.requirements.location;
  if (prefs.workModes && prefs.workModes.length) {
    const want = prefs.workModes.map((m) => m.replace("_", "-")).join(" or ");
    if (!isKnown(loc)) out.push({ key: "work-mode", label: "Work mode", value: "unknown", reason: "The official page doesn’t state whether it is on-site, hybrid or remote", source: "official-source" });
    else if (loc.value.mode === "in_person") {
      const inPerson = prefs.workModes.includes("on_site") || prefs.workModes.includes("hybrid");
      out.push(inPerson
        ? { key: "work-mode", label: "Work mode", value: "partial", reason: "It is done in person; the official page doesn’t say whether that is fully on-site or hybrid", source: "official-source" }
        : { key: "work-mode", label: "Work mode", value: "mismatch", reason: `It is done in person at a stated place, not remote; you prefer ${want}`, source: "your-profile" });
    } else if (prefs.workModes.includes(loc.value.mode)) out.push({ key: "work-mode", label: "Work mode", value: "match", reason: `${loc.value.mode.replace("_", "-")}, as you prefer`, source: "your-profile" });
    else out.push({ key: "work-mode", label: "Work mode", value: "mismatch", reason: `It is ${loc.value.mode.replace("_", "-")}; you prefer ${want}`, source: "your-profile" });
  }
  if (prefs.paidOnly) {
    const comp = c.requirements.compensation;
    if (!isKnown(comp)) out.push({ key: "paid", label: "Paid", value: "unknown", reason: "The official page doesn’t say whether it is paid", source: "official-source" });
    else if (comp.value.paid) out.push({ key: "paid", label: "Paid", value: "match", reason: "Stated as paid, as you prefer", source: "official-source" });
    else out.push({ key: "paid", label: "Paid", value: "mismatch", reason: "Stated as unpaid; you asked for paid only", source: "official-source" });
  }
  return out;
}

function fitBandOf(factors: PreferenceFactor[]): FitBand {
  const known = factors.filter((f) => f.value !== "unknown");
  if (!known.length || known.length < Math.ceil(factors.length / 2)) return "unknown";
  const credit = known.reduce((n, f) => n + (f.value === "match" ? 1 : f.value === "partial" ? 0.5 : 0), 0) / known.length;
  return credit >= 0.85 ? "strong" : credit >= 0.65 ? "good" : credit >= 0.4 ? "mixed" : "limited";
}

/* ---------------- the whole match ---------------- */

export interface CareerMatchInput {
  c: CareerOpportunity;
  profile: CareerProfile;
  today: string;
  readiness?: ReadinessResult | null;
  skillName?: (id: string) => string;
}

const NO_DEADLINE_ORDER = 100_000;

export function assessCareerMatch({ c, profile, today, readiness, skillName }: CareerMatchInput): CareerMatch {
  const o = c.o;
  const state = careerLifecycle(o, today);
  const open = isOpenState(state);
  const lifecycleResult = { state, open, label: lifecycleLabel(state) };

  // M7 first (country, level, CGPA, conditions, preference fit), then the same decision over M7's rules plus the career rules.
  const base = assessMatch(o, profile.intel, today);
  const extra = careerRules(c.requirements, profile);
  const eligibility = decideEligibility(o, [...base.eligibility.rules, ...extra], today, { decisiveMismatch: true });
  const eligibilityReasons: Reason[] = eligibility.rules.filter((r) => r.state !== "eligible").map((r) => ({ text: r.reason, source: r.source }));

  const qualification = assessQualification(c.requirements, profile.evidence, skillName);
  const demonstrated = assessDemonstrated(qualification);

  const factors: PreferenceFactor[] = [
    ...base.fit.factors.map((f) => ({ key: f.key as PreferenceFactor["key"], label: f.label, value: f.value, reason: f.reason, source: f.source })),
    ...preferenceFactors(c, profile.prefs),
  ];
  const preferences: PreferenceResult = { band: fitBandOf(factors), factors };

  const readinessSummary: ReadinessSummary | null = readiness
    ? { known: readiness.total > 0, covered: readiness.covered, total: readiness.total, missing: readiness.missing.map((i) => i.label), inProgress: readiness.inProgress.map((i) => i.label), uncertain: readiness.uncertain.map((i) => i.label) }
    : null;

  const priority = priorityOf(c, { ...base, eligibility, fit: { ...base.fit, band: preferences.band } }, today, open);

  let bucket: LaunchBucket;
  if (!open) bucket = "not-open";
  else if (eligibility.state === "not-eligible") bucket = "not-eligible";
  else if (qualification.state === "qualified") bucket = "qualified-now";
  else if (qualification.state === "almost") bucket = "almost-there";
  else if (qualification.state === "not-yet") bucket = "not-yet";
  else bucket = "requirements-unknown";

  return { id: o.id, kind: c.kind, lifecycle: lifecycleResult, eligibility: { ...eligibility, reasons: eligibilityReasons }, qualification, demonstrated, preferences, readiness: readinessSummary, priority, bucket };
}

const ELIG_ORDER = { eligible: 0, likely: 1, "cannot-tell": 2, "not-eligible": 3 } as const;
const FIT_ORDER: Record<FitBand, number> = { strong: 0, good: 1, mixed: 2, limited: 3, unknown: 4 };

function priorityOf(c: CareerOpportunity, match: Parameters<typeof assessPriority>[1], today: string, open: boolean): LaunchPriority | null {
  const o = c.o;
  if (!open || match.eligibility.state === "not-eligible") return null;
  if (hasDeadline(o)) {
    const p = assessPriority(o, match, today);
    return p ? { band: p.band, reasons: p.reasons, daysLeft: p.daysLeft, order: p.order } : null;
  }
  // No stated closing date: M7 priority needs one. Never invent it; say so and rank behind opportunities that state one.
  const verification = listingVerification(o, today).state;
  const reasons = ["No closing date is stated, so Providia can’t say how soon to act. Check the official page.", `Listing verification is ${verification.replaceAll("-", " ")}`];
  return { band: "need-more-information", reasons, daysLeft: null, order: [ELIG_ORDER[match.eligibility.state], 0, 4, FIT_ORDER[match.fit.band], NO_DEADLINE_ORDER] };
}

/** Compare two matches for display order: priority tuple (eligibility, verification, deadline band, fit, days left). Pure. */
export function compareMatches(a: CareerMatch, b: CareerMatch): number {
  const pa = a.priority;
  const pb = b.priority;
  if (!pa || !pb) return pa ? -1 : pb ? 1 : a.id.localeCompare(b.id);
  for (let i = 0; i < Math.min(pa.order.length, pb.order.length); i++) {
    const d = pa.order[i]! - pb.order[i]!;
    if (d) return d;
  }
  return a.id.localeCompare(b.id);
}

