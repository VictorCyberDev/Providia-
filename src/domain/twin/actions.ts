import type { LaunchAction, LaunchActionKind } from "../launch/nba";
import type { FundingCandidate, TwinAction, TwinActionSource, TwinInput, TwinLearningItem, TwinNext } from "./types";

/**
 * The ONE next action across every module (M17). The Twin does not re-decide what each module recommends:
 *   - career/launch actions come from `nextBestLaunchAction` (src/domain/launch/nba.ts), which itself wraps the career diagnosis
 *     `nextBestAction` (src/domain/career/diagnosis.ts) and the Application OS plan;
 *   - funding (scholarship and similar) actions come from the M7 intelligence layer through `FundingCandidate`;
 *   - learning momentum comes from Learn's own resume target.
 * The Twin adds ONLY the cross-module precedence below, so a deadline in one module can outrank a goal step in another.
 *
 * Precedence (lower tier first). Within a tier: urgent first, then the nearest stated deadline (an unstated deadline sorts last, it is
 * never treated as far away), then the module order (launch, funding, learn, career, profile), then the module's own order, then id.
 *
 *   0 deadline-critical   a started application whose next step is due within that step's usual lead time (the module's own `urgent`
 *                         flag), or any step the module itself marks urgent
 *   1 blocking            a fact or prerequisite that stops everything else: missing profile facts needed to match anything, the
 *                         facts needed to check eligibility for a saved opportunity, a prerequisite skill that unlocks a saved one
 *   2 in-flight           the next step of an application you already started, or interview practice after you submitted
 *   3 ready-to-apply      a qualified opportunity you have not started, or a saved one you can start now
 *   4 getting-qualified   the skill step that unlocks a saved or almost-qualified opportunity
 *   5 learning            a course already in progress (Learn's resume point)
 *   6 goal                the gap to your primary career goal, or choosing one
 *   7 explore             practise interviews, look for openings, save something to plan against
 *   8 check-source        a fact the official source does not state: check the page, Providia will not guess
 *
 * Nothing here is a probability. An action is chosen by a rule, and every action carries the reasons the owning module gave.
 */
export const PRECEDENCE = [
  { id: "deadline-critical", label: "A deadline is close and a step is still open" },
  { id: "blocking", label: "Something blocks the rest" },
  { id: "in-flight", label: "An application you already started" },
  { id: "ready-to-apply", label: "Ready to apply" },
  { id: "getting-qualified", label: "Getting qualified" },
  { id: "learning", label: "Learning in progress" },
  { id: "goal", label: "Your career goal" },
  { id: "explore", label: "Explore and practise" },
  { id: "check-source", label: "Waiting on a source" },
] as const;
export type TwinTierId = (typeof PRECEDENCE)[number]["id"];
export const TIER = Object.fromEntries(PRECEDENCE.map((p, i) => [p.id, i])) as Record<TwinTierId, number>;

/** Module order inside a tier, after urgency and deadline. */
const SOURCE_ORDER: Record<TwinActionSource, number> = { launch: 0, funding: 1, learn: 2, career: 3, profile: 4 };

/** How launch's own tiers (0 to 7, see nba.ts) map onto the Twin's. A launch prerequisite that unlocks something ranks as blocking. */
function tierOfLaunch(a: LaunchAction, learningSlugs: ReadonlySet<string>): number {
  if (a.tier === 0) return TIER["deadline-critical"];
  if (a.kind === "finish_prerequisite" && a.tier <= 4) return TIER.blocking;
  let t: number;
  switch (a.tier) {
    case 1:
    case 2:
      t = TIER["in-flight"];
      break;
    case 3:
      t = TIER["ready-to-apply"];
      break;
    case 4:
      t = TIER["getting-qualified"];
      break;
    case 5:
      t = TIER.goal;
      break;
    case 6:
      t = TIER.explore;
      break;
    default:
      t = TIER["check-source"];
  }
  // A course you are already part-way through is momentum, not a fresh goal step.
  if (a.courseSlug && learningSlugs.has(a.courseSlug) && (a.kind === "complete_course" || a.kind === "finish_prerequisite") && t > TIER.learning) t = TIER.learning;
  return t;
}

const LAUNCH_CTA: Record<LaunchActionKind, string> = {
  complete_course: "Open the course",
  finish_prerequisite: "Open the course",
  verify_evidence: "Go to Proof",
  strengthen_project: "Go to Proof",
  practise_interview: "Practise the interview",
  set_goal: "Choose a goal",
  request_recommendation: "Open the application",
  prepare_document: "Open the application",
  review_application: "Open the application",
  apply: "Open the application",
  check_official_page: "Open the application",
  complete_profile: "Add your details",
  wait_for_source_fact: "Check the source",
  no_course_available: "See the gap",
};

const isExternal = (href: string | null) => href !== null && /^https?:\/\//.test(href);

function fromLaunch(a: LaunchAction, learning: TwinLearningItem[]): TwinAction {
  const slugs = new Set(learning.filter((l) => !l.completed).map((l) => l.slug));
  const tier = tierOfLaunch(a, slugs);
  const course = a.courseSlug ? learning.find((l) => l.slug === a.courseSlug && !l.completed) : undefined;
  const starts = a.kind === "apply" && a.target.type === "opportunity" && a.target.id !== null && a.href === null;
  // Choosing a goal happens on the Career page (its role chooser); the launch module's own link for this action points at Learn, which has none.
  const href = a.kind === "set_goal" ? "/app/career" : course && tier === TIER.learning ? course.href : a.href;
  return {
    id: `launch:${a.kind}:${a.target.type}:${a.target.id ?? "none"}`,
    source: "launch",
    kind: a.kind,
    title: a.title,
    because: a.because,
    urgent: a.urgent,
    tier,
    tierId: PRECEDENCE[tier]!.id,
    tierLabel: PRECEDENCE[tier]!.label,
    daysLeft: a.daysLeft ?? null,
    href,
    external: isExternal(href),
    cta: starts ? "Start application" : course && tier === TIER.learning ? "Continue" : LAUNCH_CTA[a.kind],
    run: starts ? { type: "start-application", oppId: a.target.id! } : null,
  };
}

function tierOfFunding(f: FundingCandidate): number | null {
  if (f.kind === "track-application" || f.kind === "find-other") return null; // information, not an action
  if (f.urgent) return TIER["deadline-critical"];
  switch (f.kind) {
    case "complete-profile":
      return TIER.blocking;
    case "practice-interview":
      return TIER["in-flight"];
    case "explore":
      return TIER.explore;
    case "verify-requirement":
      return f.hasApplication ? TIER["in-flight"] : TIER["check-source"];
    default:
      // upload-document, draft-statement, request-recommendation, build-cv, start-application, apply-now
      return f.hasApplication ? TIER["in-flight"] : TIER["ready-to-apply"];
  }
}

function fromFunding(f: FundingCandidate): TwinAction | null {
  const tier = tierOfFunding(f);
  if (tier === null) return null;
  return {
    id: `funding:${f.kind}:${f.oppId ?? "none"}`,
    source: "funding",
    kind: f.kind,
    title: f.title,
    because: f.reason ? [f.reason] : [],
    urgent: f.urgent,
    tier,
    tierId: PRECEDENCE[tier]!.id,
    tierLabel: PRECEDENCE[tier]!.label,
    daysLeft: f.daysLeft,
    href: f.href,
    external: f.external,
    cta: f.cta,
    run: f.startOppId ? { type: "start-application", oppId: f.startOppId, ...(f.thenPath ? { then: f.thenPath } : {}) } : null,
  };
}

/** English plural for the words the Twin uses: consonant+y -> ies (opportunity), sibilant -> es (match), otherwise s (day, skill). */
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(w) ? `${w}es` : `${w}s`}`;

function fromProfile(blockers: string[]): TwinAction {
  const tier = TIER.blocking;
  return {
    id: "profile:complete:onboarding",
    source: "profile",
    kind: "complete-profile",
    title: `Add your ${blockers[0]!.toLowerCase()} to see matches`,
    because: [`Providia needs your ${blockers.map((b) => b.toLowerCase()).join(" and ")} to check what you qualify for. Nothing is matched against a guess.`],
    urgent: false,
    tier,
    tierId: PRECEDENCE[tier]!.id,
    tierLabel: PRECEDENCE[tier]!.label,
    daysLeft: null,
    href: "/onboarding",
    external: false,
    cta: "Finish",
    run: null,
  };
}

function fromLearning(l: TwinLearningItem): TwinAction {
  const tier = TIER.learning;
  const because = [`You have passed ${l.lessonsPassed} of ${plural(l.lessonsTotal, "lesson")} in ${l.title}.`];
  if (l.minutesRemaining !== null && l.minutesRemaining > 0) because.push(`About ${l.minutesRemaining} minutes are left.`);
  because.push(l.resume ? `You left off at “${l.resume.title}”.` : "Every lesson is passed; the assessment is next.");
  return {
    id: `learn:continue:${l.slug}`,
    source: "learn",
    kind: l.resume ? "continue_course" : "take_assessment",
    title: l.resume ? `Continue ${l.title}` : `Take the ${l.title} assessment`,
    because,
    urgent: false,
    tier,
    tierId: PRECEDENCE[tier]!.id,
    tierLabel: PRECEDENCE[tier]!.label,
    daysLeft: null,
    href: l.href,
    external: false,
    cta: l.resume ? "Continue" : "Take the assessment",
    run: null,
  };
}

/** Most recently visited first; a course never visited sorts after one that was, then by slug so the order is stable. */
const byRecentVisit = (a: TwinLearningItem, b: TwinLearningItem) => (b.lastSeenAt ? Date.parse(b.lastSeenAt) : -Infinity) - (a.lastSeenAt ? Date.parse(a.lastSeenAt) : -Infinity) || a.slug.localeCompare(b.slug);

/**
 * Collect candidates from every module and apply the precedence. `considered` counts distinct candidates so the page can say "1 of N".
 */
export function chooseNext(input: TwinInput): TwinNext {
  const learning = input.learning ?? [];
  const inProgress = learning.filter((l) => !l.completed && l.lessonsTotal > 0).sort(byRecentVisit);
  const out: Array<TwinAction & { order: number }> = [];
  let order = 0;
  const push = (a: TwinAction | null) => {
    if (a) out.push({ ...a, order: order++ });
  };

  if (input.profile.blockers.length) push(fromProfile(input.profile.blockers));
  for (const a of [input.launch?.primary, ...(input.launch?.queue ?? [])]) if (a) push(fromLaunch(a, learning));
  push(input.funding ? fromFunding(input.funding) : null);

  // A course in progress becomes its own candidate unless a launch action already covers that course.
  const launchCourses = new Set([input.launch?.primary, ...(input.launch?.queue ?? [])].flatMap((a) => (a?.courseSlug ? [a.courseSlug] : [])));
  for (const l of inProgress) if (!launchCourses.has(l.slug)) push(fromLearning(l));

  // Ready for the goal role with nothing else pending at or above "ready to apply": point at openings, never at a guess of success.
  const d = input.career?.diagnosis;
  if (d && d.label === "Ready" && input.career?.goal && !out.some((a) => a.tier <= TIER["ready-to-apply"])) {
    const tier = TIER["ready-to-apply"];
    push({
      id: "career:ready:openings",
      source: "career",
      kind: "look_for_openings",
      title: `Look for openings that fit ${input.career.goal.roleName}`,
      because: [`Your evidence meets the stated requirements for ${input.career.goal.roleName}.`, "Readiness is not a chance of being hired; the next step is to compare real, open opportunities."],
      urgent: false,
      tier,
      tierId: PRECEDENCE[tier]!.id,
      tierLabel: PRECEDENCE[tier]!.label,
      daysLeft: null,
      href: "/app/launch",
      external: false,
      cta: "See openings",
      run: null,
    });
  }

  const seen = new Set<string>();
  const sorted = out
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        Number(b.urgent) - Number(a.urgent) ||
        (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER) ||
        SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] ||
        a.order - b.order ||
        a.id.localeCompare(b.id),
    )
    .filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)))
    .map((a): TwinAction => {
      const { order: _order, ...rest } = a;
      void _order;
      return rest;
    });
  return {
    primary: sorted[0] ?? null,
    queue: sorted.slice(1, 7),
    considered: sorted.length,
    idle: sorted.length ? null : idleSentence(input),
  };
}

function idleSentence(input: TwinInput): string {
  if (input.account !== "ready") return "Nothing needs your attention in what is saved on this device. Sign in to bring your learning and proof into the plan.";
  return "Nothing needs your attention right now. Save an opportunity or choose a career goal and your next step will appear here.";
}
