import { skillState, levelLabel } from "./evidence";
import { prerequisiteChain, skillDepth } from "./graph";
import { levelRank, type CareerFramework, type CourseOffer, type Diagnosis, type EvidenceRecord, type Importance, type Level, type NextAction, type RequirementResult, type Role } from "./types";

const WEIGHT: Record<Importance, number> = { core: 3, important: 2, supporting: 1 };

function classify(level: Level, target: Level, selfDeclaredOnly: boolean): { status: RequirementResult["status"]; reason: string } {
  if (levelRank(level) >= levelRank(target)) return { status: "met", reason: `Evidence reaches ${levelLabel(level).toLowerCase()}, which meets the ${levelLabel(target).toLowerCase()} the role expects.` };
  if (level === "unknown") return { status: "no_evidence", reason: `No evidence yet. The role expects ${levelLabel(target).toLowerCase()}.` };
  if (selfDeclaredOnly) return { status: "needs_evidence", reason: `Only your own claim so far. The role expects ${levelLabel(target).toLowerCase()}, which needs assessed or demonstrated work.` };
  return { status: "building", reason: `Currently ${levelLabel(level).toLowerCase()}; the role expects ${levelLabel(target).toLowerCase()}.` };
}

/**
 * Deterministic, explainable diagnosis of a learner against one role.
 * - `coverage` is the weighted share of requirement weight already met (partial credit for progress toward a target).
 *   It describes how far the evidence goes, never a chance of being hired.
 * - The label is a rule, not a score threshold: see `labelFor`.
 */
export function diagnose(framework: CareerFramework, roleId: string, evidence: EvidenceRecord[]): Diagnosis {
  const role = framework.roles.find((r) => r.id === roleId);
  if (!role) throw new Error(`unknown role ${roleId}`);
  const skillName = new Map(framework.skills.map((s) => [s.id, s.name]));

  const requirements: RequirementResult[] = role.requirements.map((q) => {
    const st = skillState(q.skill, evidence);
    const { status, reason } = classify(st.level, q.target, st.selfDeclaredOnly);
    return { skill: q.skill, skillName: skillName.get(q.skill) ?? q.skill, importance: q.importance, target: q.target, level: st.level, status, reason, evidenceKinds: st.kinds, ignoredRecords: st.ignored };
  });

  let total = 0;
  let got = 0;
  for (const r of requirements) {
    const w = WEIGHT[r.importance];
    total += w;
    got += w * Math.min(1, levelRank(r.level) / levelRank(r.target));
  }
  const coverage = total ? Math.round((100 * got) / total) : 0;
  const label = labelFor(requirements);
  const met = requirements.filter((r) => r.status === "met").map((r) => r.skill);
  const gaps = requirements.filter((r) => r.status !== "met").sort(byImpact(framework)).map((r) => r.skill);
  return { roleId: role.id, roleName: role.name, label, coverage, requirements, met, gaps, explanation: explain(role, requirements, label, coverage), framework: framework.info };
}

/** Label rule. Core gaps outrank everything: no evidence on a core skill -> Missing Skill; an unevidenced claim -> Needs Evidence. */
function labelFor(reqs: RequirementResult[]): Diagnosis["label"] {
  const core = reqs.filter((r) => r.importance === "core");
  const important = reqs.filter((r) => r.importance === "important");
  if ([...core, ...important].every((r) => r.status === "met")) return "Ready";
  if (core.some((r) => r.status === "no_evidence")) return "Missing Skill";
  if (core.some((r) => r.status === "needs_evidence")) return "Needs Evidence";
  return "Building";
}

const byImpact = (f: CareerFramework) => (a: RequirementResult, b: RequirementResult) =>
  WEIGHT[b.importance] - WEIGHT[a.importance] || skillDepth(f, a.skill) - skillDepth(f, b.skill) || a.skill.localeCompare(b.skill);

function explain(role: Role, reqs: RequirementResult[], label: Diagnosis["label"], coverage: number): string[] {
  const out: string[] = [];
  const n = (s: RequirementResult["status"], imp?: Importance) => reqs.filter((r) => r.status === s && (!imp || r.importance === imp)).length;
  const coreMet = reqs.filter((r) => r.importance === "core" && r.status === "met").length;
  const coreTotal = reqs.filter((r) => r.importance === "core").length;
  out.push(`${role.name}: ${label}. ${coreMet} of ${coreTotal} core requirements are met by your evidence.`);
  if (n("no_evidence", "core")) out.push(`${n("no_evidence", "core")} core skill${n("no_evidence", "core") === 1 ? " has" : "s have"} no evidence yet, so the label is Missing Skill until each has at least some.`);
  else if (n("needs_evidence", "core")) out.push(`${n("needs_evidence", "core")} core skill${n("needs_evidence", "core") === 1 ? " is" : "s are"} only claimed, not evidenced, so the label is Needs Evidence.`);
  out.push(`Requirement coverage is ${coverage}%: weighted progress across all requirements (core counts 3, important 2, supporting 1). It measures evidence against this role's requirements. It is not a prediction of being hired.`);
  const ignored = reqs.reduce((s, r) => s + r.ignoredRecords.length, 0);
  if (ignored) out.push(`${ignored} evidence record${ignored === 1 ? " was" : "s were"} ignored because the recorder had no authority to vouch for it.`);
  return out;
}

/**
 * The single next action, with reasons. Deterministic order:
 * 1. take the highest-impact unmet requirement (core first, foundations first);
 * 2. if one of its prerequisites is not yet practised, do that prerequisite first;
 * 3. choose the action from the current evidence level: learn, continue, assess, build proof, or verify a claim;
 * 4. with nothing left unmet, the action is to apply.
 * Courses come from `catalog`; when none teaches the skill the answer is honest: no course yet.
 */
export function nextBestAction(framework: CareerFramework, diagnosis: Diagnosis, evidence: EvidenceRecord[], catalog: CourseOffer[]): { primary: NextAction; queue: NextAction[] } {
  const published = catalog.filter((c) => c.published);
  const unmet = diagnosis.requirements.filter((r) => r.status !== "met").sort(byImpact(framework));
  if (!unmet.length) return { primary: { kind: "apply", skill: null, courseSlug: null, title: `You meet every listed requirement for ${diagnosis.roleName}. Look at current opportunities and start an application.`, because: ["Every requirement for this role is met by valid evidence."] }, queue: [] };

  const actions = unmet.map((req) => actionFor(framework, req, evidence, published));
  const seen = new Set<string>();
  const unique = actions.filter((a) => {
    const k = `${a.kind}:${a.skill}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { primary: unique[0]!, queue: unique.slice(1, 6) };
}

function bestCourse(skill: string, catalog: CourseOffer[], want: (c: CourseOffer) => boolean = () => true): CourseOffer | undefined {
  return catalog.filter((c) => c.skills.some((s) => s.skill === skill) && want(c)).sort((a, b) => levelRank(b.skills.find((s) => s.skill === skill)!.upTo) - levelRank(a.skills.find((s) => s.skill === skill)!.upTo))[0];
}

function actionFor(framework: CareerFramework, req: RequirementResult, evidence: EvidenceRecord[], catalog: CourseOffer[]): NextAction {
  const because: string[] = [`${req.skillName} is a ${req.importance} requirement for this role at ${levelLabel(req.target).toLowerCase()}.`, req.reason];
  // Prerequisites first.
  for (const pre of prerequisiteChain(framework, req.skill)) {
    const st = skillState(pre, evidence);
    if (levelRank(st.level) < levelRank("practised")) {
      const name = framework.skills.find((s) => s.id === pre)?.name ?? pre;
      const course = bestCourse(pre, catalog);
      const why = [...because, `${name} comes before ${req.skillName} and is not yet practised (currently ${levelLabel(st.level).toLowerCase()}).`];
      return course
        ? { kind: st.level === "unknown" ? "learn" : "continue", skill: pre, courseSlug: course.slug, title: `${st.level === "unknown" ? "Start" : "Continue"} ${course.title} to build ${name}`, because: why }
        : { kind: "no_course", skill: pre, courseSlug: null, title: `${name} comes first, and Providia has no published course for it yet`, because: why };
    }
  }
  const level = req.level;
  if (level === "unknown") {
    const course = bestCourse(req.skill, catalog);
    return course
      ? { kind: "learn", skill: req.skill, courseSlug: course.slug, title: `Start ${course.title}`, because: [...because, `${course.title} teaches ${req.skillName}.`] }
      : { kind: "no_course", skill: req.skill, courseSlug: null, title: `No published Providia course teaches ${req.skillName} yet`, because };
  }
  if (req.status === "needs_evidence") {
    const course = bestCourse(req.skill, catalog, (c) => c.hasAssessment);
    return course
      ? { kind: "verify_claim", skill: req.skill, courseSlug: course.slug, title: `Verify your ${req.skillName} by taking the ${course.title} assessment`, because: [...because, "A claim becomes evidence only through an assessment or accepted work."] }
      : { kind: "no_course", skill: req.skill, courseSlug: null, title: `No assessment is available yet to verify ${req.skillName}`, because };
  }
  if (levelRank(level) < levelRank("assessed") && levelRank(req.target) >= levelRank("assessed")) {
    const course = bestCourse(req.skill, catalog);
    if (!course) return { kind: "no_course", skill: req.skill, courseSlug: null, title: `No published Providia course covers ${req.skillName} further`, because };
    return level === "practised"
      ? { kind: "assess", skill: req.skill, courseSlug: course.slug, title: `Take the ${course.title} assessment`, because: [...because, "You have practised it; the assessment is what turns practice into assessed evidence."] }
      : { kind: "continue", skill: req.skill, courseSlug: course.slug, title: `Continue ${course.title}`, because };
  }
  // assessed but the role wants demonstrated: proof of real work
  const proof = bestCourse(req.skill, catalog, (c) => c.hasProject || c.hasSimulation);
  return proof
    ? { kind: "build_proof", skill: req.skill, courseSlug: proof.slug, title: `Complete the ${proof.hasProject ? "project" : "work simulation"} in ${proof.title}`, because: [...because, "The role expects demonstrated skill: an accepted project or simulation, not just a passed test."] }
    : { kind: "no_course", skill: req.skill, courseSlug: null, title: `No project or simulation is available yet to demonstrate ${req.skillName}`, because };
}
