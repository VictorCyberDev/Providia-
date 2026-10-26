import { diagnose, nextBestAction as careerNextAction } from "../career/diagnosis";
import { FRAMEWORKS } from "../career/registry";
import type { CareerFramework, CourseOffer, Diagnosis, EvidenceRecord, NextAction as CareerAction, Role } from "../career/types";
import { LEAD_DAYS, REFEREE_LEAD_DAYS } from "@/lib/intel/config";
import type { ApplicationOsPlan } from "@/lib/intel/application-os";
import { hasDeadline, isOpenState, type CareerLifecycle, type CareerOpportunity } from "./opportunity";
import type { CareerMatch } from "./match";
import { skillsOf } from "./requirements";
import type { InterviewState } from "./interview-progress";

/**
 * The combined Next Best Action (M29). One deterministic rule set over: the career goal and diagnosis, major gaps, deadlines,
 * saved opportunities, active applications (through the Application OS plan), learning progress, proof gaps and interview state.
 * It outputs actions with reasons, in a stable order. It never outputs a chance of being hired, and an unknown fact produces
 * "wait for / check the source", never an assumption.
 *
 * Tiers (lower is first). Within a tier: urgent first, then nearest deadline, then the kind order below, then id.
 *   0 deadline-critical     an active application's next step, with fewer days left than that step usually needs
 *   1 application-in-flight the next step of an application you already started
 *   2 after-submission      you submitted something whose process includes an interview: practise it
 *   3 ready-to-apply        a qualified opportunity you have not started (or the profile fact that blocks knowing)
 *   4 qualify               the skill step that unlocks a saved opportunity, or the nearest "almost there" one
 *   5 goal                  the gap to your primary career goal, or setting one
 *   6 interview-baseline    interview practice, when you have a goal but little or no practice
 *   7 check-source          a saved opportunity whose deadline, skills or requirements the source does not state
 */
export type LaunchActionKind =
  | "set_goal"
  | "complete_profile"
  | "finish_prerequisite"
  | "complete_course"
  | "strengthen_project"
  | "verify_evidence"
  | "apply"
  | "request_recommendation"
  | "prepare_document"
  | "check_official_page"
  | "review_application"
  | "practise_interview"
  | "wait_for_source_fact"
  | "no_course_available";

export const TIER_LABEL = ["Deadline-critical", "Application in progress", "After you applied", "Ready to apply", "Getting qualified", "Your career goal", "Interview practice", "Waiting on the source"] as const;

export interface LaunchAction {
  kind: LaunchActionKind;
  title: string;
  because: string[];
  urgent: boolean;
  tier: number;
  tierLabel: string;
  target: { type: "opportunity" | "application" | "skill" | "course" | "goal" | "interview" | "profile"; id: string | null };
  href: string | null;
  skill?: string;
  courseSlug?: string;
  daysLeft?: number | null;
}

export interface NbaApplication {
  appId: string;
  oppId: string;
  status: "saved" | "in-progress" | "submitted" | "decision";
  plan: ApplicationOsPlan;
  daysLeft: number | null;
  lifecycle: CareerLifecycle;
  /** True when the official process, as recorded from the official page, includes an interview. */
  interviewInProcess: boolean;
  href: string;
}

export interface NbaEnrollment {
  slug: string;
  title: string;
  lessonsPassed: number;
  lessonsTotal: number;
  completed: boolean;
}

export interface LaunchNbaInput {
  today: string;
  goal: { roleId: string; roleName: string } | null;
  diagnosis: Diagnosis | null;
  catalog: CourseOffer[];
  evidence: EvidenceRecord[];
  enrollments: NbaEnrollment[];
  opportunities: Array<{ c: CareerOpportunity; match: CareerMatch }>;
  /** Ids of opportunities the learner saved (without necessarily starting an application). */
  saved: string[];
  applications: NbaApplication[];
  interviews: InterviewState;
  skillName?: (id: string) => string;
  /** Test seam; defaults to every authored vertical. */
  framework?: CareerFramework;
}

export interface LaunchNba {
  primary: LaunchAction | null;
  queue: LaunchAction[];
  /** How many candidate actions were considered, so the UI can say "1 of N". */
  considered: number;
}

const KIND_ORDER: LaunchActionKind[] = ["request_recommendation", "prepare_document", "check_official_page", "review_application", "apply", "complete_profile", "finish_prerequisite", "complete_course", "verify_evidence", "strengthen_project", "practise_interview", "set_goal", "wait_for_source_fact", "no_course_available"];

let merged: CareerFramework | null = null;
/** One framework holding every vertical's skills, so prerequisites resolve across schools. */
export function mergedFramework(): CareerFramework {
  merged ??= {
    info: { vertical: "all", version: FRAMEWORKS.map((f) => `${f.info.vertical}@${f.info.version}`).join(","), basis: "Union of the authored vertical frameworks.", reviewedOn: FRAMEWORKS[0]!.info.reviewedOn },
    competencies: FRAMEWORKS.flatMap((f) => f.competencies),
    skills: FRAMEWORKS.flatMap((f) => f.skills),
    roles: FRAMEWORKS.flatMap((f) => f.roles),
  };
  return merged;
}

const mk = (tier: number, a: Omit<LaunchAction, "tier" | "tierLabel">): LaunchAction => ({ ...a, tier, tierLabel: TIER_LABEL[tier]! });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const daysText = (d: number) => (d === 0 ? "It closes today" : `It closes in ${plural(d, "day")}`);

/* ---- application steps (Application OS plan -> action) ---- */

function fromApplication(a: NbaApplication, c: CareerOpportunity | undefined, title: string): LaunchAction | null {
  const next = a.plan.next;
  const isOpen = isOpenState(a.lifecycle);
  const base = { target: { type: "application" as const, id: a.appId }, href: a.href, daysLeft: a.daysLeft };
  const kindWord = c?.kindLabel.toLowerCase() ?? "opportunity";
  if (!isOpen) {
    // A closed, unverified or flagged opportunity is never pushed as open. Say what is true and where to confirm.
    return mk(7, { ...base, kind: "check_official_page", title: `Check whether “${title}” is still open`, urgent: false, because: [a.lifecycle === "closed" ? `The stated closing date has passed, so Providia will not encourage submitting this ${kindWord}.` : `Providia cannot show this ${kindWord} as open (${a.lifecycle.replace("-", " ")}).`, "Confirm on the official page before spending more time on it."] });
  }
  const left = a.daysLeft;
  const due = (lead: number) => left !== null && left <= lead;
  const when = (lead: number) => (due(lead) && left !== null ? [`${daysText(left)}, and this step usually takes about ${plural(lead, "day")}.`] : []);
  switch (next.kind) {
    case "requirements-check":
      return mk(1, { ...base, kind: "wait_for_source_fact", title: `Confirm the live requirements for “${title}”`, urgent: false, because: ["Providia does not have a complete requirement set for this opportunity.", "Check the official page; nothing will be prepared against a guess."] });
    case "deadline-check":
      return mk(7, { ...base, kind: "check_official_page", title: `Check the official page for “${title}”`, urgent: false, because: [next.detail] });
    case "requirement": {
      if (next.label.startsWith("Verify")) return mk(due(3) ? 0 : 1, { ...base, kind: "check_official_page", title: `${next.label} for “${title}”`, urgent: due(3), because: [next.detail, ...when(3)] });
      if (next.requirementKind === "letter") return mk(due(REFEREE_LEAD_DAYS) ? 0 : 1, { ...base, kind: "request_recommendation", title: `Request your recommendation for “${title}”`, urgent: due(REFEREE_LEAD_DAYS), because: [next.detail, `Referees usually need about ${plural(REFEREE_LEAD_DAYS, "day")}.`, ...when(REFEREE_LEAD_DAYS)] });
      const lead = next.requirementKind === "statement" ? LEAD_DAYS.statement : LEAD_DAYS.document;
      return mk(due(lead) ? 0 : 1, { ...base, kind: "prepare_document", title: `${next.label} for “${title}”`, urgent: due(lead), because: [next.detail, ...when(lead)] });
    }
    case "portal-review":
    case "final-review":
      return mk(due(3) ? 0 : 1, { ...base, kind: "review_application", title: `${next.label} for “${title}”`, urgent: due(3), because: [next.detail, ...when(3)] });
    case "submit":
      return mk(due(3) ? 0 : 1, { ...base, kind: "apply", title: `Submit “${title}” on the official portal`, urgent: due(3), because: [next.detail, "Providia does not submit for you. Submission happens on the provider’s own portal.", ...when(3)] });
    case "track":
      return null;
  }
}

/* ---- learning gaps (career domain action -> launch action) ---- */

function fromCareerAction(a: CareerAction, firstUnmetSkill: string | null, enrollments: NbaEnrollment[], tier: number, forWhat: string, nameOf: (id: string) => string): LaunchAction {
  const because = [...a.because];
  const course = a.courseSlug ? enrollments.find((e) => e.slug === a.courseSlug) : undefined;
  if (course && !course.completed && course.lessonsTotal > 0) because.push(`You have passed ${course.lessonsPassed} of ${plural(course.lessonsTotal, "lesson")} in ${course.title}.`);
  because.push(forWhat);
  const target = a.courseSlug ? { type: "course" as const, id: a.courseSlug } : { type: "skill" as const, id: a.skill };
  const common = { because, urgent: false, target, ...(a.skill ? { skill: a.skill } : {}), ...(a.courseSlug ? { courseSlug: a.courseSlug } : {}), href: a.courseSlug ? `/app/learn/${a.courseSlug}` : null, daysLeft: null as number | null };
  switch (a.kind) {
    case "learn":
    case "continue": {
      const prerequisite = a.skill !== null && firstUnmetSkill !== null && a.skill !== firstUnmetSkill;
      return mk(tier, { ...common, kind: prerequisite ? "finish_prerequisite" : "complete_course", title: prerequisite ? `Finish the prerequisite first: ${a.title}` : a.title });
    }
    case "assess":
    case "verify_claim":
      return mk(tier, { ...common, kind: "verify_evidence", title: a.title, href: "/app/proof" });
    case "build_proof":
      return mk(tier, { ...common, kind: "strengthen_project", title: a.title, href: "/app/proof" });
    case "no_course":
      return mk(tier, { ...common, kind: "no_course_available", title: a.title, href: null, because: [...because, `${a.skill ? nameOf(a.skill) : "This skill"} cannot be built inside Providia yet; this is listed so the gap is not hidden.`] });
    case "apply":
      return mk(tier, { ...common, kind: "apply", title: a.title, href: "/app/explore" });
  }
}

/** A role built from what the official page states as skill requirements, so the career domain can plan the learning. */
export function opportunityRole(c: CareerOpportunity, nameOf: (id: string) => string): Role | null {
  const { stated, hard, preferred } = skillsOf(c.requirements);
  if (!stated || (!hard.length && !preferred.length)) return null;
  return {
    id: `opportunity:${c.o.id}`,
    name: c.o.shortTitle || c.o.title,
    family: "Opportunity",
    summary: `Skills stated on the official page of ${c.o.title}.`,
    requirements: [
      ...hard.map((s) => ({ skill: s.skill, importance: "core" as const, target: s.level, why: `${nameOf(s.skill)} is stated as a must-have on the official page.` })),
      ...preferred.map((s) => ({ skill: s.skill, importance: "supporting" as const, target: s.level, why: `${nameOf(s.skill)} is stated as preferred on the official page.` })),
    ],
  };
}

function planFor(role: Role, framework: CareerFramework, evidence: EvidenceRecord[], catalog: CourseOffer[]) {
  const fw: CareerFramework = { ...framework, roles: [role] };
  const diag = diagnose(fw, role.id, evidence);
  const must = diag.requirements.filter((r) => r.importance === "core" && r.status !== "met");
  const first = diag.gaps.find((g) => must.some((m) => m.skill === g)) ?? diag.gaps[0] ?? null;
  const { primary } = careerNextAction(fw, diag, evidence, catalog);
  return { diag, primary, first, mustUnmet: must.length };
}

/* ---- the whole thing ---- */

export function nextBestLaunchAction(input: LaunchNbaInput): LaunchNba {
  const { evidence, catalog, enrollments, opportunities, saved, applications, interviews } = input;
  const framework = input.framework ?? mergedFramework();
  const nameOf = input.skillName ?? ((id: string) => framework.skills.find((s) => s.id === id)?.name ?? id);
  const byId = new Map(opportunities.map((x) => [x.c.o.id, x]));
  const out: LaunchAction[] = [];
  const titleOf = (id: string) => byId.get(id)?.c.o.shortTitle ?? byId.get(id)?.c.o.title ?? id;

  const started = new Set(applications.map((a) => a.oppId));
  const active = applications.filter((a) => a.status === "saved" || a.status === "in-progress");
  const savedOnly = saved.filter((id) => !started.has(id) && byId.has(id));

  // Tiers 0, 1, 7: applications already in the Application OS.
  for (const a of active) {
    const act = fromApplication(a, byId.get(a.oppId)?.c, titleOf(a.oppId));
    if (act) out.push(act);
  }

  // Tier 2: submitted, and the process includes an interview.
  for (const a of applications.filter((x) => x.status === "submitted" || x.status === "decision")) {
    if (!a.interviewInProcess) continue;
    const because = [`You submitted “${titleOf(a.oppId)}”, and its official process includes an interview.`];
    because.push(interviews.sessions ? `You have ${plural(interviews.sessions, "practice session")} so far${interviews.lastPracticedOn ? `, the last on ${interviews.lastPracticedOn}` : ""}.` : "You have not practised yet.");
    const weak = interviews.byCompetency.filter((t) => t.weak).map((t) => t.label);
    if (weak.length) because.push(`Your lowest coverage so far is in ${weak.slice(0, 2).join(" and ")}.`);
    out.push(mk(2, { kind: "practise_interview", title: `Practise the interview for “${titleOf(a.oppId)}”`, because, urgent: false, target: { type: "interview", id: a.oppId }, href: `/app/launch/interviews?opp=${encodeURIComponent(a.oppId)}`, daysLeft: null }));
  }

  // Tier 3: qualified, open, not started.
  const ready = opportunities
    .filter(({ c, match }) => match.bucket === "qualified-now" && !started.has(c.o.id) && match.eligibility.state !== "not-eligible" && match.priority)
    .sort((x, y) => (x.match.priority!.order[4] ?? 0) - (y.match.priority!.order[4] ?? 0));
  for (const { c, match } of ready.slice(0, 3)) {
    if (match.eligibility.state === "cannot-tell") {
      const need = match.eligibility.rules.filter((r) => r.state === "cannot-tell" && r.source === "your-profile").map((r) => r.reason);
      out.push(mk(3, { kind: "complete_profile", title: `Add the facts needed to check “${c.o.shortTitle}”`, because: [`Your evidence meets the skills it states, but eligibility can’t be checked yet.`, ...need.slice(0, 3)], urgent: false, target: { type: "profile", id: c.o.id }, href: "/app/launch#profile", daysLeft: match.priority!.daysLeft }));
      continue;
    }
    const days = match.priority!.daysLeft;
    const because = [match.qualification.hard.length ? `Your evidence meets ${plural(match.qualification.hard.length, "must-have skill")} it states.` : "It states no must-have skills.", match.eligibility.state === "eligible" ? "Eligibility is confirmed on the current checks." : "Eligibility looks possible, but the official page should be read: " + (match.eligibility.reasons[0]?.text ?? "some conditions are unconfirmed") + "."];
    if (days !== null) because.push(daysText(days) + ".");
    if (match.readiness?.known && match.readiness.missing.length) because.push(`Documents still to prepare: ${match.readiness.missing.slice(0, 3).join(", ")}.`);
    out.push(mk(3, { kind: "apply", title: `Start your application for “${c.o.shortTitle}”`, because, urgent: days !== null && days <= 3, target: { type: "opportunity", id: c.o.id }, href: null, daysLeft: days }));
  }

  // Tier 4: the skill step that unlocks a saved opportunity, or the nearest almost-there one.
  const targets = [
    ...[...active.map((a) => a.oppId), ...savedOnly].map((id) => ({ id, why: "saved" })),
    ...opportunities.filter(({ match }) => match.bucket === "almost-there").sort((a, b) => totalGap(a.match) - totalGap(b.match)).slice(0, 2).map(({ c }) => ({ id: c.o.id, why: "almost" })),
  ];
  const seenTargets = new Set<string>();
  for (const t of targets) {
    if (seenTargets.has(t.id)) continue;
    seenTargets.add(t.id);
    const x = byId.get(t.id);
    if (!x || !x.match.lifecycle.open || x.match.eligibility.state === "not-eligible") continue;
    if (x.match.qualification.state === "qualified" || x.match.qualification.state === "unknown") continue;
    const role = opportunityRole(x.c, nameOf);
    if (!role) continue;
    const p = planFor(role, framework, evidence, catalog);
    if (!p.mustUnmet) continue;
    const why = t.why === "saved" ? `You saved “${x.c.o.shortTitle}”, which states ${plural(p.mustUnmet, "must-have skill")} you have not yet evidenced.` : `“${x.c.o.shortTitle}” is within reach: its unmet must-have skills are each one level away.`;
    const act = fromCareerAction(p.primary, p.first, enrollments, 4, why, nameOf);
    act.daysLeft = x.match.priority?.daysLeft ?? null;
    out.push(act);
  }

  // Tier 5: the primary goal.
  if (!input.goal) {
    out.push(mk(5, { kind: "set_goal", title: "Choose the role you are working toward", because: ["Without a career goal Providia can’t tell which gaps matter most.", "Pick a role and the plan comes from that role’s stated requirements and your evidence."], urgent: false, target: { type: "goal", id: null }, href: "/app/career", daysLeft: null }));
  } else if (input.diagnosis) {
    const d = input.diagnosis;
    const first = d.gaps[0] ?? null;
    const { primary } = careerNextAction({ ...framework, roles: framework.roles }, d, evidence, catalog);
    if (primary.kind !== "apply") out.push(fromCareerAction(primary, first, enrollments, 5, `Your goal is ${input.goal.roleName}; the current label is ${d.label} (${d.coverage}% requirement coverage, which is not a hiring chance).`, nameOf));
  }

  // Tier 6: interview baseline.
  if (input.goal && (interviews.sessions === 0 || interviews.byCompetency.some((t) => t.weak))) {
    const weak = interviews.byCompetency.filter((t) => t.weak).map((t) => t.label);
    out.push(mk(6, { kind: "practise_interview", title: interviews.sessions === 0 ? `Try a practice interview for ${input.goal.roleName}` : "Practise the competencies you covered least", because: interviews.sessions === 0 ? ["You have not done a practice interview yet.", "Practice shows coverage of what a strong answer includes. It is not evidence of skill and never changes your skill levels."] : [`Your coverage was lowest in ${weak.slice(0, 2).join(" and ")}.`, "Practice shows coverage of what a strong answer includes. It is not evidence of skill."], urgent: false, target: { type: "interview", id: input.goal.roleId }, href: `/app/launch/interviews?role=${encodeURIComponent(input.goal.roleId)}`, daysLeft: null }));
  }

  // Tier 7: a saved opportunity the source leaves unknown.
  for (const id of savedOnly) {
    const x = byId.get(id);
    if (!x || !x.match.lifecycle.open) continue;
    const gaps: string[] = [];
    if (!hasDeadline(x.c.o)) gaps.push("a closing date");
    if (!x.match.qualification.stated) gaps.push("the skills it needs");
    if (x.match.eligibility.rules.some((r) => r.state === "cannot-tell" && r.source === "official-source")) gaps.push("some eligibility conditions");
    if (!gaps.length) continue;
    out.push(mk(7, { kind: "wait_for_source_fact", title: `Check the official page for “${x.c.o.shortTitle}”`, because: [`The official page doesn’t state ${gaps.join(", ")}.`, "Providia won’t guess these. Check the page, or wait until Providia’s next verification records them."], urgent: false, target: { type: "opportunity", id }, href: x.c.o.officialUrl, daysLeft: x.match.priority?.daysLeft ?? null }));
  }

  // Order and de-duplicate.
  const kindRank = (k: LaunchActionKind) => KIND_ORDER.indexOf(k);
  const sorted = out
    .sort((a, b) => a.tier - b.tier || Number(b.urgent) - Number(a.urgent) || (a.daysLeft ?? 99_999) - (b.daysLeft ?? 99_999) || kindRank(a.kind) - kindRank(b.kind) || (a.target.id ?? "").localeCompare(b.target.id ?? ""))
    .filter((a, i, all) => all.findIndex((b) => b.kind === a.kind && b.target.type === a.target.type && b.target.id === a.target.id) === i);
  return { primary: sorted[0] ?? null, queue: sorted.slice(1, 7), considered: sorted.length };
}

const totalGap = (m: CareerMatch) => m.qualification.hard.reduce((n, s) => n + s.gap, 0);
