import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EvidenceRecord } from "../../src/domain/career/types";
import { DeltaCard } from "../../src/components/career/DeltaCard";
import { EvidenceMap } from "../../src/components/career/EvidenceMap";
import { FirstRun } from "../../src/components/career/FirstRun";
import { GapList, TopGaps } from "../../src/components/career/GapList";
import { GoalForm } from "../../src/components/career/GoalForm";
import { GoalsList } from "../../src/components/career/GoalsList";
import { NextActionCard } from "../../src/components/career/NextActionCard";
import { OpportunityList } from "../../src/components/career/OpportunityList";
import { PathCard } from "../../src/components/career/PathCard";
import { ReadinessCard } from "../../src/components/career/ReadinessCard";
import { RoleChooser } from "../../src/components/career/RoleChooser";
import { SkillMap } from "../../src/components/career/SkillMap";
import { roleGroups } from "../../src/lib/career/framework";
import { applySave, EMPTY_FIELDS } from "../../src/lib/career/goals";
import { matchRelated } from "../../src/lib/career/opportunity-link";
import { buildOverview, goalView } from "../../src/lib/career/overview";
import { CONTENT, OPPS, ROLE } from "./career-app-fixture";

/**
 * Renders every career component to static HTML from the real view model and prints it as JSON. Run by career-app-render.spec.ts through tsx:
 * Playwright's own transform treats JSX specially, so server rendering has to happen outside the test runner.
 */
const NOW = "2026-10-25T10:00:00.000Z";
let n = 0;
const ev = (skill: string, kind: EvidenceRecord["kind"], authority: EvidenceRecord["authority"]): EvidenceRecord => ({ id: `r${++n}`, skill, kind, authority, at: NOW });
const goals = applySave([], "u", ROLE, { ...EMPTY_FIELDS, seniority: "entry", horizonMonths: 12 }, false, "00000000-0000-4000-8000-000000000001", NOW).goals;
const view = (evidence: EvidenceRecord[], content = CONTENT) => buildOverview({ goals, evidence, content, snapshots: [], today: "2026-10-25", opportunities: (r) => matchRelated(r, OPPS, "2026-10-25") }).primary!;
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

const EVIDENCE = [
  ev("ai.prompt-design", "assessment_passed", "system"),
  ev("ai.structured-outputs", "lesson_completed", "system"),
  ev("ai.automation-workflow-design", "self_declared", "learner"),
  ev("ai.workflow-platform-integration", "project_accepted", "learner"),
  ev("sw.python-programming", "lesson_completed", "system"),
];

const g = goalView(goals[0]!);
const two = applySave(goals, "u", "rag-engineer", EMPTY_FIELDS, false, "00000000-0000-4000-8000-000000000002", NOW).goals;
const retired = [...two, { ...two[0]!, id: "00000000-0000-4000-8000-000000000003", roleId: "retired", isPrimary: false }];
const p = view(EVIDENCE);
const noCourse = view([], { ...CONTENT, offers: [] });
const pathP = view([ev("ai.ai-concepts", "assessment_passed", "system"), ev("ai.generative-ai-capabilities", "assessment_passed", "system")]);

const out: Record<string, string> = {
  readiness: html(h(ReadinessCard, { p })),
  gaps: html(h(GapList, { gaps: p.gaps })),
  gapsEmpty: html(h(GapList, { gaps: [] })),
  gapsTop: html(h(TopGaps, { gaps: p.gaps, limit: 3, allHref: "/app/career?tab=skills" })),
  gapsTopOne: html(h(TopGaps, { gaps: p.gaps, limit: 1, allHref: "/app/career?tab=skills" })),
  skillMap: html(h(SkillMap, { competencies: p.skillMap })),
  evidenceMap: html(h(EvidenceMap, { p })),
  nextNoCourse: html(h(NextActionCard, noCourse.nextBestAction)),
  nextWithEvidence: html(h(NextActionCard, p.nextBestAction)),
  path: html(h(PathCard, { path: pathP.path! })),
  opportunities: html(h(OpportunityList, { r: view([]).opportunities })),
  opportunitiesEmpty: html(h(OpportunityList, { r: matchRelated({ id: "x", family: "f", vertical: "none" }, OPPS, "2026-10-25") })),
  deltaFirst: html(h(DeltaCard, { p })),
  deltaSame: html(h(DeltaCard, { p: { ...p, changes: { ...p.changes, first: false, summary: [] } } })),
  deltaChanged: html(h(DeltaCard, { p: { ...p, changes: { ...p.changes, first: false, summary: ["Prompt design: No evidence to Assessed."] } } })),
  firstRun: html(h(FirstRun, { groups: roleGroups(), hasEvidence: false })),
  roleChooser: html(h(RoleChooser, { groups: roleGroups(), chosen: new Set([ROLE]) })),
  goalFormExisting: html(h(GoalForm, { roleId: ROLE, existing: g, hasOtherGoals: false })),
  goalFormOthers: html(h(GoalForm, { roleId: ROLE, existing: null, hasOtherGoals: true })),
  goalFormUpdate: html(h(GoalForm, { roleId: ROLE, existing: { ...g, isPrimary: false }, hasOtherGoals: true })),
  goalsList: html(h(GoalsList, { goals: retired.map((x) => goalView(x)) })),
};
process.stdout.write(JSON.stringify({ ...out, __label: p.readiness.label, __coverage: String(p.readiness.coverage) }));
