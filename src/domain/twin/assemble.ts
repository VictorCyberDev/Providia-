import { KIND_LEVEL, isValidRecord, skillState } from "../career/evidence";
import { levelRank, type EvidenceRecord } from "../career/types";
import { READINESS_DISCLAIMER } from "@/lib/career/copy";
import { chooseNext } from "./actions";
import { deriveChanges } from "./changes";
import type {
  AccountState,
  ApplicationsData,
  DeadlineItem,
  GapItem,
  GoalData,
  InterviewData,
  JourneyStage,
  JourneyState,
  LearningData,
  ProofData,
  ProofItem,
  TwinInput,
  TwinSection,
  TwinSource,
  TwinState,
  UnknownItem,
} from "./types";

/**
 * The Career Twin assembler (M17): a PURE function. Same input, same output; no clock, no network, no storage, no model.
 * It combines read models that other modules computed (career diagnosis, Learn progress, the evidence ledger, matched opportunities,
 * applications, interview practice, recent events) into one TwinState. Every section names its source and says why it says what it says.
 *
 * What it will not do: estimate a chance of being hired, infer anything about the person beyond what they recorded, treat a claim as
 * proof, or turn an unloaded read model into "nothing there". An input that could not be loaded makes its sections `unavailable`.
 */

const MODULE_LABEL = { profile: "Your profile", career: "Career Intelligence", learn: "Learn", mastery: "Proof", launch: "Career launch", funding: "Funding intelligence", applications: "Applications", interviews: "Interview practice", today: "Providia Today" } as const;
const src = (module: keyof typeof MODULE_LABEL, asOf: string | null = null): TwinSource => ({ module, label: MODULE_LABEL[module], asOf });
/** English plural for the words the Twin uses: consonant+y -> ies (opportunity), sibilant -> es (match), otherwise s (day, skill). */
export const plural = (n: number, w: string) => `${n} ${n === 1 ? w : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(w) ? `${w}es` : `${w}s`}`;
const ACCOUNT_REASON: Record<Exclude<AccountState, "ready">, string> = {
  "signed-out": "you are not signed in",
  offline: "accounts are not available in this build",
  error: "your records could not be read just now",
};
const accountWhy = (a: Exclude<AccountState, "ready">) => `This needs your account, and ${ACCOUNT_REASON[a]}. Nothing is assumed in its place.`;

function section<T>(title: string, availability: TwinSection<T>["availability"], source: TwinSource, why: string, data: T): TwinSection<T> {
  return { title, availability, source, why, data };
}

/* ---------------------------------------------------------------- proof */

export function proofOf(evidence: EvidenceRecord[], nameOf: (s: string) => string): ProofData {
  const skills = [...new Set(evidence.filter(isValidRecord).map((r) => r.skill))];
  const proven: ProofItem[] = [];
  const claimedOnly: ProofData["claimedOnly"] = [];
  let learningOnly = 0;
  for (const skill of skills) {
    const st = skillState(skill, evidence);
    if (st.level === "unknown") continue;
    if (levelRank(st.level) >= levelRank("assessed")) {
      const top = evidence.filter((r) => r.skill === skill && isValidRecord(r) && KIND_LEVEL[r.kind] === st.level).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))[0]!;
      proven.push({ skill, skillName: nameOf(skill), level: st.level, at: top.at, kind: top.kind });
    } else if (st.selfDeclaredOnly) claimedOnly.push({ skill, skillName: nameOf(skill) });
    else learningOnly++;
  }
  proven.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.skill.localeCompare(b.skill));
  claimedOnly.sort((a, b) => a.skill.localeCompare(b.skill));
  return { proven, claimedOnly, learningOnly, totalSkillsWithEvidence: proven.length + claimedOnly.length + learningOnly };
}

/* ---------------------------------------------------------------- journey */

const STAGES: Array<{ id: JourneyStage["id"]; label: string; href: string }> = [
  { id: "find", label: "Find", href: "/app/explore" },
  { id: "understand", label: "Understand", href: "/app/career" },
  { id: "qualify", label: "Qualify", href: "/app/career" },
  { id: "prepare", label: "Prepare", href: "/app/applications" },
  { id: "learn", label: "Learn", href: "/app/learn" },
  { id: "prove", label: "Prove", href: "/app/proof" },
  { id: "apply", label: "Apply", href: "/app/applications" },
  { id: "advance", label: "Advance", href: "/app/launch/interviews" },
];

/**
 * Where you are in Find, Understand, Qualify, Prepare, Learn, Prove, Apply, Advance. Each stage has its own state from recorded facts;
 * stages are not a strict sequence (people learn while they apply), so several can be "done" or "current" at once. `position` is the first
 * stage still in progress, else the first still to do.
 */
function journeyOf(i: TwinInput, goalKnown: boolean, proof: ProofData | null, learning: LearningData | null): { stages: JourneyStage[]; position: JourneyStage["id"] | null } {
  const ready = i.account === "ready";
  const apps = i.applications;
  const active = apps.filter((a) => a.status === "saved" || a.status === "in-progress");
  const submitted = apps.filter((a) => a.status === "submitted" || a.status === "decision");
  const d = i.career?.diagnosis ?? null;
  const st = (id: JourneyStage["id"], state: JourneyState, why: string): JourneyStage => ({ ...STAGES.find((s) => s.id === id)!, state, why });

  const findDone = i.saved.length + apps.length + i.fits.length > 0;
  const stages: JourneyStage[] = [
    st("find", findDone ? "done" : "current", findDone ? `${plural(i.saved.length + apps.length, "opportunity")} saved or started, ${plural(i.fits.length, "match")} for you.` : "Nothing saved yet. Explore opportunities and save the ones you want to plan around."),
    goalKnown
      ? st("understand", "done", `You chose ${i.career!.goal!.roleName}, so its stated requirements are on your plan.`)
      : ready
        ? st("understand", "todo", "Choose a role to see exactly what it asks for.")
        : apps.length
          ? st("understand", "current", "You are reading the requirements of what you saved. A career goal needs an account.")
          : st("understand", "unknown", `Your career goal needs your account, and ${ACCOUNT_REASON[i.account as Exclude<AccountState, "ready">] ?? "it is not loaded"}.`),
    d
      ? d.label === "Ready"
        ? st("qualify", "done", `Your evidence meets the stated requirements for ${d.roleName}.`)
        : st("qualify", "current", `${d.roleName}: ${d.label}, ${d.coverage}% of requirements covered. This is evidence against a role, not a chance of being hired.`)
      : st("qualify", "unknown", goalKnown ? "The diagnosis could not be computed." : "Qualifying is measured against a role. Without a goal it is unknown."),
    apps.some((a) => a.status === "in-progress" && a.requirementsTotal !== null)
      ? apps.some((a) => a.requirementsTotal !== null && a.requirementsTotal > 0 && a.requirementsDone === a.requirementsTotal && a.status === "in-progress")
        ? st("prepare", "done", "At least one application has every recorded requirement ready.")
        : st("prepare", "current", `${plural(apps.filter((a) => a.status === "in-progress").length, "application")} in progress.`)
      : submitted.length
        ? st("prepare", "done", "You have submitted what you prepared.")
        : st("prepare", "todo", active.length ? "Start an application from something you saved." : "Preparation starts when you start an application."),
    learning
      ? learning.inProgress.length
        ? st("learn", "current", `${plural(learning.inProgress.length, "course")} in progress.`)
        : learning.completed
          ? st("learn", "done", `${plural(learning.completed, "course")} completed.`)
          : st("learn", "todo", "No course started yet.")
      : st("learn", "unknown", "Learning progress needs your account."),
    proof
      ? proof.proven.length
        ? st("prove", "done", `${plural(proof.proven.length, "skill")} assessed or demonstrated.`)
        : proof.totalSkillsWithEvidence
          ? st("prove", "current", "Only claims or course activity so far; nothing assessed yet.")
          : st("prove", "todo", "No evidence recorded yet.")
      : st("prove", "unknown", "Proof needs your account."),
    submitted.length
      ? st("apply", "done", `${plural(submitted.length, "application")} submitted.`)
      : apps.some((a) => a.status === "in-progress")
        ? st("apply", "current", "Finish the preparation, then submit on the official portal. Providia never submits for you.")
        : st("apply", "todo", "No application started yet."),
    submitted.length ? st("advance", "current", "Waiting on outcomes. Practise the interview if the process includes one.") : st("advance", "todo", "Outcomes and interviews come after you apply."),
  ];
  const position = stages.find((s) => s.state === "current")?.id ?? stages.find((s) => s.state === "todo")?.id ?? null;
  return { stages, position };
}

/* ---------------------------------------------------------------- unknowns */

function unknownsOf(i: TwinInput, goalKnown: boolean, proof: ProofData | null): UnknownItem[] {
  const out: UnknownItem[] = [];
  if (i.profile.blockers.length) out.push({ id: "profile-blockers", text: `Your ${i.profile.blockers.map((b) => b.toLowerCase()).join(", ")} ${i.profile.blockers.length === 1 ? "is" : "are"} not set, so opportunities cannot be matched to you yet.`, href: "/onboarding" });
  if (i.account !== "ready") out.push({ id: "account", text: `Your goal, learning and proof are unknown here: ${ACCOUNT_REASON[i.account]}.`, href: i.account === "signed-out" ? "/login?next=%2Fapp" : null });
  else if (!goalKnown) out.push({ id: "no-goal", text: "Your career goal is not set, so Providia cannot say which skills matter for you.", href: "/app/career" });
  const d = i.career?.diagnosis;
  if (d) {
    const none = d.requirements.filter((r) => r.importance === "core" && r.status === "no_evidence");
    if (none.length) out.push({ id: "core-no-evidence", text: `No evidence yet for ${plural(none.length, "core skill")} of ${d.roleName}: ${none.slice(0, 3).map((r) => r.skillName).join(", ")}${none.length > 3 ? " and more" : ""}. That is unknown, not a verdict that you lack them.`, href: "/app/career" });
  }
  if (proof && proof.claimedOnly.length) out.push({ id: "claims-only", text: `${plural(proof.claimedOnly.length, "skill")} ${proof.claimedOnly.length === 1 ? "rests" : "rest"} on your own claim only: ${proof.claimedOnly.slice(0, 3).map((c) => c.skillName).join(", ")}. A claim is not proof.`, href: "/app/proof" });
  const undated = [...i.saved.filter((s) => s.daysLeft === null), ...i.applications.filter((a) => (a.status === "saved" || a.status === "in-progress") && a.daysLeft === null)];
  if (undated.length) out.push({ id: "undated", text: `${plural(undated.length, "saved or started opportunity", )} ${undated.length === 1 ? "does" : "do"} not state a closing date. Check the official page; Providia does not guess one.`, href: undated[0]!.href });
  for (const a of i.applications.filter((x) => (x.status === "saved" || x.status === "in-progress") && x.requirementsTotal === null)) out.push({ id: `requirements:${a.id}`, text: `The official page for ${a.title} does not list requirements Providia could record, so its readiness is unknown.`, href: a.href });
  const stated = [i.launch?.primary, ...(i.launch?.queue ?? [])].filter((a) => a && a.kind === "wait_for_source_fact");
  for (const a of stated) out.push({ id: `source:${a!.target.id}`, text: a!.because[0] ?? a!.title, href: a!.href });
  const seen = new Set<string>();
  return out.filter((u) => (seen.has(u.id) ? false : (seen.add(u.id), true)));
}

/* ---------------------------------------------------------------- the assembler */

export function assembleTwin(i: TwinInput): TwinState {
  const ready = i.account === "ready";
  const notReady = i.account !== "ready" ? i.account : null;
  const nameOf = (s: string) => i.skillNames[s] ?? s;
  const d = i.career?.diagnosis ?? null;
  const goal = i.career?.goal ?? null;
  const goalKnown = Boolean(goal && d);

  /* goal */
  const goalData: GoalData = {
    hasGoal: goalKnown,
    roleId: goal?.roleId ?? null,
    roleName: goal?.roleName ?? null,
    label: d?.label ?? null,
    coverage: d?.coverage ?? null,
    explanation: d?.explanation ?? [],
    metCount: d?.met.length ?? 0,
    gapCount: d?.gaps.length ?? 0,
    noEvidenceCount: d?.requirements.filter((r) => r.status === "no_evidence").length ?? 0,
    disclaimer: READINESS_DISCLAIMER,
  };
  const goalSection = notReady
    ? section("Where you want to go", "unavailable", src("career"), accountWhy(notReady), goalData)
    : goalKnown
      ? section("Where you want to go", "known", src("career", i.career?.lastSnapshotAt ?? null), `Your primary goal is ${goal!.roleName}. The label and coverage come from your recorded evidence against the role's stated requirements.`, goalData)
      : section("Where you want to go", "empty", src("career"), "You have not chosen a role yet, so there is nothing to measure against.", goalData);

  /* gaps */
  const gapItems: GapItem[] = d
    ? d.gaps
        .map((s) => d.requirements.find((r) => r.skill === s)!)
        .slice(0, 5)
        .map((r) => ({ skill: r.skill, skillName: r.skillName, importance: r.importance, status: r.status, level: r.level, target: r.target, reason: r.reason }))
    : [];
  const gapsSection = notReady
    ? section("What is missing", "unavailable", src("career"), accountWhy(notReady), { items: [] })
    : !goalKnown
      ? section("What is missing", "empty", src("career"), "Gaps are measured against a role. Choose one to see them.", { items: [] })
      : gapItems.length
        ? section("What is missing", "known", src("career"), `The ${plural(gapItems.length, "requirement")} furthest from ${goal!.roleName}, most important first.`, { items: gapItems })
        : section("What is missing", "known", src("career"), `Every stated requirement of ${goal!.roleName} is met by your evidence.`, { items: [] });

  /* proof */
  const proof = ready ? proofOf(i.evidence, nameOf) : null;
  const latestEvidence = i.evidence.map((r) => r.at).sort().pop() ?? null;
  const proofSection = !proof
    ? section("What you have proven", "unavailable", src("mastery"), accountWhy(notReady ?? "error"), { proven: [], claimedOnly: [], learningOnly: 0, totalSkillsWithEvidence: 0 } as ProofData)
    : proof.totalSkillsWithEvidence === 0
      ? section("What you have proven", "empty", src("mastery"), "No evidence is recorded yet. Finishing lessons, passing an assessment or having a project accepted creates it.", proof)
      : proof.proven.length === 0
        ? section("What you have proven", "partial", src("mastery", latestEvidence), "Everything recorded so far is your own claim or course activity. Nothing is assessed or demonstrated yet.", proof)
        : section("What you have proven", "known", src("mastery", latestEvidence), `${plural(proof.proven.length, "skill")} reach assessed or higher, from records the server wrote after scoring or review.`, proof);

  /* learning */
  const learning: LearningData | null =
    ready && i.learning
      ? (() => {
          const inProgress = i.learning.filter((l) => !l.completed && l.lessonsTotal > 0).sort((a, b) => (b.lastSeenAt ? Date.parse(b.lastSeenAt) : -Infinity) - (a.lastSeenAt ? Date.parse(a.lastSeenAt) : -Infinity) || a.slug.localeCompare(b.slug));
          return { inProgress, completed: i.learning.filter((l) => l.completed).length, resume: inProgress[0] ?? null };
        })()
      : null;
  const learningSection = !learning
    ? section("Continue learning", "unavailable", src("learn"), accountWhy(notReady ?? "error"), { inProgress: [], completed: 0, resume: null } as LearningData)
    : learning.inProgress.length
      ? section("Continue learning", "known", src("learn", learning.resume?.lastSeenAt ?? null), `${plural(learning.inProgress.length, "course")} in progress; the one you visited last is first.`, learning)
      : section("Continue learning", "empty", src("learn"), learning.completed ? `You have completed ${plural(learning.completed, "course")} and have none in progress.` : "You have not started a course. Lessons are free to read, and your place is saved once you start.", learning);

  /* opportunities that fit */
  const fits = [...i.fits].sort((a, b) => Number(b.strong) - Number(a.strong) || (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
  const fitsSection = i.profile.blockers.length
    ? section("Opportunities that fit", "unavailable", src("funding"), `Matching needs your ${i.profile.blockers.map((b) => b.toLowerCase()).join(" and ")}.`, { fits: [], total: 0 })
    : fits.length
      ? section("Opportunities that fit", "known", src("funding"), "Matches come from each module's own rules (eligibility, qualification, preferences and readiness stay separate). They are not a chance of being selected.", { fits: fits.slice(0, 5), total: fits.length })
      : section("Opportunities that fit", "empty", src("funding"), "Nothing open currently matches what you have told Providia. New opportunities are added as they are found and confirmed.", { fits: [], total: 0 });

  /* applications */
  const counts = {
    inProgress: i.applications.filter((a) => a.status === "in-progress").length,
    submitted: i.applications.filter((a) => a.status === "submitted").length,
    decided: i.applications.filter((a) => a.status === "decision").length,
    saved: i.saved.length + i.applications.filter((a) => a.status === "saved").length,
  };
  const appData: ApplicationsData = { items: [...i.applications].sort((a, b) => (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id)), counts };
  const appsSection = i.applications.length
    ? section("Applications", "known", src("applications"), "Each application keeps its own checklist. Providia tracks the steps and never submits for you.", appData)
    : section("Applications", "empty", src("applications"), i.saved.length ? `You have ${plural(i.saved.length, "saved opportunity")} and no application started.` : "You have not started an application.", appData);

  /* deadlines */
  const items: DeadlineItem[] = [];
  let undated = 0;
  for (const a of i.applications) {
    if (a.status === "submitted" || a.status === "decision") continue;
    if (a.daysLeft === null || a.deadline === null) undated++;
    else if (a.daysLeft >= 0) items.push({ id: a.id, title: a.title, href: a.href, daysLeft: a.daysLeft, deadline: a.deadline, source: "application", track: a.track, stage: a.status === "in-progress" ? "In progress" : "Saved" });
  }
  const started = new Set(i.applications.map((a) => a.oppId));
  for (const s of i.saved) {
    if (started.has(s.id)) continue;
    if (s.daysLeft === null || s.deadline === null) undated++;
    else if (s.daysLeft >= 0) items.push({ id: s.id, title: s.title, href: s.href, daysLeft: s.daysLeft, deadline: s.deadline, source: "saved", track: s.track, stage: "Saved, not started" });
  }
  items.sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id));
  const deadlinesSection = items.length || undated
    ? section("Deadlines", "known", src("applications"), "Only closing dates an official page states are placed on the timeline. Closed items are not shown.", { items, undated })
    : section("Deadlines", "empty", src("applications"), "Save an opportunity or start an application and its closing date will appear here.", { items, undated });

  /* interviews */
  const iv = i.interviews;
  const ivData: InterviewData = { sessions: iv?.sessions ?? 0, lastPracticedOn: iv?.lastPracticedOn ?? null, weak: iv?.byCompetency.filter((c) => c.weak).map((c) => c.label) ?? [], improving: iv?.byCompetency.filter((c) => c.direction === "improving").map((c) => c.label) ?? [] };
  const interviewsSection = !iv
    ? section("Interview practice", "unavailable", src("interviews"), accountWhy(notReady ?? "error"), ivData)
    : iv.sessions === 0
      ? section("Interview practice", "empty", src("interviews"), "You have not done a practice interview. Practice shows how much of a strong answer you covered; it is never skill evidence.", ivData)
      : section("Interview practice", "known", src("interviews", iv.lastPracticedOn), `${plural(iv.sessions, "practice session")}. Trends show coverage of what a strong answer includes, and need at least two answers to be shown.`, ivData);

  /* changes */
  const ch = deriveChanges({ now: i.now, windowDays: i.windowDays, rows: i.rows, notices: i.notices, applications: i.applications, career: i.career, skillNames: i.skillNames, courseTitles: i.courseTitles });
  const changesSection = ch.items.length
    ? section("What changed", ready ? "known" : "partial", src("career", ch.items[0]!.at), ready ? `Recorded in the last ${plural(ch.windowDays, "day")}, newest first.` : `Recorded on this device in the last ${plural(ch.windowDays, "day")}. Learning and proof changes need your account.`, ch)
    : section("What changed", ready ? "empty" : "partial", src("career"), ready ? `Nothing was recorded in the last ${plural(ch.windowDays, "day")}.` : "Learning and proof changes need your account; nothing else was recorded in this window.", ch);

  /* Providia Today */
  const todaySection = i.todayEdition
    ? section("Providia Today", "known", src("today", i.todayEdition.date), i.todayEdition.noNews ? "Today's edition reports no news: nothing newly checked, changed or closing soon." : "Counts come from today's public edition.", { teaser: i.todayEdition })
    : section("Providia Today", "unavailable", src("today"), "Today's edition could not be read just now.", { teaser: null });

  const journey = journeyOf(i, goalKnown, proof, learning);
  const journeySection = section(
    "Where you are",
    "known",
    src("career"),
    "Eight stages from finding an opportunity to advancing. Each stage's state comes from something you recorded; stages overlap, so more than one can be in progress.",
    journey,
  );

  const profileSection = i.profile.blockers.length
    ? section("Your profile", "partial", src("profile"), `Your ${i.profile.blockers.map((b) => b.toLowerCase()).join(" and ")} ${i.profile.blockers.length === 1 ? "is" : "are"} not set, so nothing can be matched to you yet.`, i.profile)
    : i.profile.missing.length
      ? section("Your profile", "partial", src("profile"), `Matching works. ${plural(i.profile.missing.length, "detail")} would sharpen it.`, i.profile)
      : section("Your profile", "known", src("profile"), "Everything Providia asks for is filled in.", i.profile);

  const unknowns = unknownsOf(i, goalKnown, proof);
  const unknownsSection = unknowns.length
    ? section("What is still unknown", "known", src("career"), "These are facts Providia does not have. It does not fill them in.", { items: unknowns })
    : section("What is still unknown", "empty", src("career"), "Nothing the Twin tracks is unknown right now.", { items: [] });

  return {
    generatedAt: i.now,
    today: i.today,
    account: i.account,
    firstName: i.firstName,
    journey: journeySection,
    profile: profileSection,
    goal: goalSection,
    gaps: gapsSection,
    proof: proofSection,
    learning: learningSection,
    fits: fitsSection,
    applications: appsSection,
    deadlines: deadlinesSection,
    interviews: interviewsSection,
    unknowns: unknownsSection,
    changes: changesSection,
    todayEdition: todaySection,
    next: chooseNext(i),
  };
}

