import type { Diagnosis, EvidenceRecord, Importance, Level, ReadinessLabel, RequirementStatus } from "../career/types";
import type { InterviewState } from "../launch/interview-progress";
import type { LaunchNba } from "../launch/nba";

/**
 * Career Twin (M17): types for the pure assembler.
 *
 * The Twin is an ORCHESTRATION layer over read models that other modules already computed deterministically. It owns no facts of its own, it
 * stores nothing, and it never estimates anything (no hiring probability, no psychological model, no protected traits). Every section carries
 * its source and a one-sentence "why" so the page can always answer "where did this come from?".
 */

export type TwinModule = "profile" | "career" | "learn" | "mastery" | "launch" | "funding" | "applications" | "interviews" | "today";

/** Where a section came from and how fresh it is. `asOf` is a timestamp the source recorded, or null when the source records none. */
export interface TwinSource {
  module: TwinModule;
  label: string;
  asOf: string | null;
}

/**
 * known        the read model loaded and has content
 * empty        the read model loaded and there is honestly nothing yet (a first-run state, not a gap in the data)
 * partial      some inputs are missing or unstated, so the section is incomplete and says so
 * unavailable  the read model could NOT be loaded here (signed out, accounts off, a failed read). Unknown stays unknown: never rendered as "empty".
 */
export type Availability = "known" | "empty" | "partial" | "unavailable";

export interface TwinSection<T> {
  title: string;
  availability: Availability;
  source: TwinSource;
  /** One sentence: why the section says what it says (or why it says nothing). */
  why: string;
  data: T;
}

export type AccountState = "ready" | "signed-out" | "offline" | "error";

/* ---------------------------------------------------------------- inputs (already-computed read models) */

export interface TwinLearningItem {
  slug: string;
  title: string;
  lessonsPassed: number;
  lessonsTotal: number;
  /** Minutes remaining as the course records them, or null when unknown. */
  minutesRemaining: number | null;
  completed: boolean;
  /** Where the learner left off, as Learn's own resume target; null when every lesson is passed. */
  resume: { id: string; title: string; href: string } | null;
  /** ISO time of the learner's last visit, or null. */
  lastSeenAt: string | null;
  /** Where to continue: the next lesson, or the assessment when all lessons are passed. */
  href: string;
}

export interface TwinApplication {
  id: string;
  oppId: string;
  title: string;
  kindLabel: string;
  track: "funding" | "career";
  status: "saved" | "in-progress" | "submitted" | "decision";
  /** Days until the stated closing date, or null when the source states none. */
  daysLeft: number | null;
  deadline: string | null;
  /** Null when the official page records no requirement list: unknown, not complete. */
  requirementsDone: number | null;
  requirementsTotal: number | null;
  nextStep: string | null;
  href: string;
  createdAt: string | null;
  submittedAt: string | null;
}

export interface TwinSavedOpportunity {
  id: string;
  title: string;
  href: string;
  track: "funding" | "career";
  daysLeft: number | null;
  deadline: string | null;
}

export interface TwinFit {
  id: string;
  /** The opportunity's slug, for the card-to-article shared-element transition. */
  slug?: string;
  title: string;
  href: string;
  track: "funding" | "career";
  /** Plain-language label from the module that decided it ("Qualified now", "Focus first"). The Twin only passes it on. */
  label: string;
  basis: "career-match" | "m7-priority";
  /** True for the strongest bands of each module (qualified now, focus first). */
  strong: boolean;
  daysLeft: number | null;
  deadline: string | null;
  /** The reasons the module gave, verbatim. */
  why: string[];
}

/** What the funding module (M7 intelligence + Application OS) says the learner should do next about scholarships and similar funding. */
export interface FundingCandidate {
  kind: "complete-profile" | "upload-document" | "draft-statement" | "request-recommendation" | "build-cv" | "verify-requirement" | "start-application" | "apply-now" | "practice-interview" | "track-application" | "find-other" | "explore";
  title: string;
  cta: string;
  href: string;
  reason: string | null;
  /** The module's own urgency flag (fewer days left than the step's usual lead time). */
  urgent: boolean;
  external: boolean;
  oppId: string | null;
  daysLeft: number | null;
  hasApplication: boolean;
  startOppId?: string;
  thenPath?: "statement";
}

export interface TwinProfile {
  /** Facts without which nothing can be matched (education level, course or field, country). */
  blockers: string[];
  strengthPct: number | null;
  missing: Array<{ label: string; href: string }>;
}

export interface TwinCareerChange {
  /** Plain-language lines the career module wrote about the last change; empty when nothing changed. */
  summary: string[];
  changedAt: string | null;
  first: boolean;
}

/** A dated fact read from the ledger, a progress table or the retention lifecycle. Every event has a real timestamp. */
export type TwinEventKind = "evidence_recorded" | "lesson_passed" | "course_completed" | "course_started" | "interview_completed";
export interface TwinEventRow {
  kind: TwinEventKind;
  /** ISO timestamp. */
  at: string;
  /** Skill id, course slug or role/opportunity id, depending on the kind. */
  ref: string;
  detail: string | null;
}

export interface TwinNotice {
  id: string;
  at: string;
  kind: "deadline" | "system" | "match" | "nudge" | "security";
  title: string;
  href?: string;
}

export interface TodayTeaser {
  date: string;
  noNews: boolean;
  counts: { newlyVerified: number; changed: number; closingSoon: number; open: number };
}

export interface TwinInput {
  /** ISO timestamp of "now" (injected so assembly is deterministic). */
  now: string;
  /** YYYY-MM-DD, the calendar day for deadline arithmetic. */
  today: string;
  account: AccountState;
  firstName: string | null;
  profile: TwinProfile;
  career: {
    goal: { roleId: string; roleName: string } | null;
    diagnosis: Diagnosis | null;
    change: TwinCareerChange | null;
    lastSnapshotAt: string | null;
  } | null;
  evidence: EvidenceRecord[];
  skillNames: Record<string, string>;
  /** Titles for the course slugs the event rows mention. An unknown slug is shown as the slug, never invented. */
  courseTitles?: Record<string, string>;
  learning: TwinLearningItem[] | null;
  interviews: InterviewState | null;
  /** The career-launch combined NBA (src/domain/launch/nba.ts), or null when it could not be computed. */
  launch: LaunchNba | null;
  funding: FundingCandidate | null;
  applications: TwinApplication[];
  saved: TwinSavedOpportunity[];
  fits: TwinFit[];
  rows: TwinEventRow[];
  notices: TwinNotice[];
  todayEdition: TodayTeaser | null;
  /** How far back "what changed" looks, in days. Default 14. */
  windowDays?: number;
}

/* ---------------------------------------------------------------- outputs */

export type TwinActionSource = "launch" | "funding" | "learn" | "profile" | "career";

export interface TwinAction {
  /** Stable id: source, kind and target, so lists key on it and tests can name it. */
  id: string;
  source: TwinActionSource;
  kind: string;
  title: string;
  because: string[];
  urgent: boolean;
  /** Twin precedence tier (see PRECEDENCE). Lower comes first. */
  tier: number;
  tierId: string;
  tierLabel: string;
  daysLeft: number | null;
  /** In-app path or an official URL; null when the action has no destination (the reason is the content). */
  href: string | null;
  external: boolean;
  cta: string;
  /** Client-run effects: starting an application creates it in the learner's own store, so it is a client action. */
  run: { type: "start-application"; oppId: string; then?: "statement" } | null;
}

export interface TwinNext {
  primary: TwinAction | null;
  queue: TwinAction[];
  considered: number;
  /** Honest sentence for when there is no action. */
  idle: string | null;
}

export interface GoalData {
  hasGoal: boolean;
  roleId: string | null;
  roleName: string | null;
  label: ReadinessLabel | null;
  /** Requirement coverage 0-100: how far evidence reaches the role's requirements. Never a chance of being hired. */
  coverage: number | null;
  explanation: string[];
  metCount: number;
  gapCount: number;
  noEvidenceCount: number;
  disclaimer: string;
}

export interface GapItem {
  skill: string;
  skillName: string;
  importance: Importance;
  status: RequirementStatus;
  level: Level;
  target: Level;
  reason: string;
}

export interface ProofItem {
  skill: string;
  skillName: string;
  level: Level;
  /** ISO time the strongest qualifying record was established. */
  at: string;
  kind: string;
}

export interface ProofData {
  /** Skills whose valid evidence reaches "assessed" or higher, newest first. */
  proven: ProofItem[];
  /** Skills where the only valid evidence is the learner's own claim. */
  claimedOnly: Array<{ skill: string; skillName: string }>;
  /** Skills with course activity but nothing assessed yet. */
  learningOnly: number;
  totalSkillsWithEvidence: number;
}

export interface LearningData {
  inProgress: TwinLearningItem[];
  completed: number;
  /** The one to resume: most recently seen in-progress course. */
  resume: TwinLearningItem | null;
}

export interface FitsData {
  fits: TwinFit[];
  total: number;
}

export interface ApplicationsData {
  items: TwinApplication[];
  counts: { inProgress: number; submitted: number; decided: number; saved: number };
}

export interface DeadlineItem {
  id: string;
  title: string;
  href: string;
  daysLeft: number;
  deadline: string;
  source: "application" | "saved";
  track: "funding" | "career";
  /** "In progress", "Saved", etc., so a deadline always says what you have done about it. */
  stage: string;
}

export interface DeadlinesData {
  items: DeadlineItem[];
  /** Saved or started items whose source states no closing date: they are not placed on the timeline and are counted here. */
  undated: number;
}

export interface InterviewData {
  sessions: number;
  lastPracticedOn: string | null;
  weak: string[];
  improving: string[];
}

export interface UnknownItem {
  id: string;
  text: string;
  href: string | null;
}

export interface ChangeItem {
  id: string;
  at: string;
  text: string;
  module: TwinModule;
  href: string | null;
}

export interface ChangesData {
  windowDays: number;
  since: string;
  items: ChangeItem[];
}

export type JourneyStageId = "find" | "understand" | "qualify" | "prepare" | "learn" | "prove" | "apply" | "advance";
export type JourneyState = "done" | "current" | "todo" | "unknown";

export interface JourneyStage {
  id: JourneyStageId;
  label: string;
  state: JourneyState;
  why: string;
  href: string;
}

export interface JourneyData {
  stages: JourneyStage[];
  /** The first stage that is current, else the first still to do; null only when every stage is done or unknown. */
  position: JourneyStageId | null;
}

export interface TwinState {
  generatedAt: string;
  today: string;
  account: AccountState;
  firstName: string | null;
  journey: TwinSection<JourneyData>;
  profile: TwinSection<TwinProfile>;
  goal: TwinSection<GoalData>;
  gaps: TwinSection<{ items: GapItem[] }>;
  proof: TwinSection<ProofData>;
  learning: TwinSection<LearningData>;
  fits: TwinSection<FitsData>;
  applications: TwinSection<ApplicationsData>;
  deadlines: TwinSection<DeadlinesData>;
  interviews: TwinSection<InterviewData>;
  unknowns: TwinSection<{ items: UnknownItem[] }>;
  changes: TwinSection<ChangesData>;
  todayEdition: TwinSection<{ teaser: TodayTeaser | null }>;
  next: TwinNext;
}
