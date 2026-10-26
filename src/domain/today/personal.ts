import { programmePath } from "@/domain/authority/facts";
import { closingSoonListings, dayNo, listingFacts } from "./franchises";
import type { NewsroomResult } from "./edition";
import type { NewsroomInput } from "./types";

/**
 * The personalised Today (M21): the public edition's facts, filtered and ordered by what the person already told Providia.
 *
 * PRIVACY. `TodayContext` is an allowlist projection: only the fields below can enter, whatever the caller passes (`sanitizeContext`
 * drops everything else, so CGPA, date of birth, phone, institution, guardian details, documents and exam results can never reach
 * the compiler). Its output is a private read model for the signed-in person: it is never stored, never shared and never mixed
 * into a public asset (the public compilers do not accept a context at all). Output items contain only public listing data plus the
 * reason the person is seeing it.
 *
 * HONESTY. If a rule cannot be applied because the person left a field blank (no country), the item is shown with that stated, not
 * silently included or excluded. Eligibility is never claimed: "your country is listed" is a fact about the listing's country list,
 * the provider decides eligibility.
 */
export interface TodayContext {
  country: string | null;
  fields: string[];
  level: string | null;
  goals: string[];
  careerGoalRoleId: string | null;
  lifecycleStage: "exploring" | "applying" | "learning" | "unknown";
  savedIds: string[];
  trackedIds: string[];
  enrolledCourseSlugs: string[];
  completedCourseSlugs: string[];
}

export const EMPTY_CONTEXT: TodayContext = { country: null, fields: [], level: null, goals: [], careerGoalRoleId: null, lifecycleStage: "unknown", savedIds: [], trackedIds: [], enrolledCourseSlugs: [], completedCourseSlugs: [] };

const str = (v: unknown, max = 80): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
const strs = (v: unknown, cap = 200, max = 120): string[] => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, max)).filter((x): x is string => x !== null))].slice(0, cap) : []);

/** Allowlist projection. Unknown keys and wrong types are dropped. */
export function sanitizeContext(raw: unknown): TodayContext {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const country = str(r.country, 2)?.toUpperCase() ?? null;
  const stage = r.lifecycleStage;
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    fields: strs(r.fields, 10, 30),
    level: str(r.level, 30),
    goals: strs(r.goals, 10, 30),
    careerGoalRoleId: str(r.careerGoalRoleId, 80),
    lifecycleStage: stage === "exploring" || stage === "applying" || stage === "learning" ? stage : "unknown",
    savedIds: strs(r.savedIds),
    trackedIds: strs(r.trackedIds),
    enrolledCourseSlugs: strs(r.enrolledCourseSlugs),
    completedCourseSlugs: strs(r.completedCourseSlugs),
  };
}

export interface PersonalItem {
  id: string;
  title: string;
  detail: string;
  href: string | null;
  reasons: string[];
  /** Fact refs behind it, so every line is traceable to a recorded fact. */
  refs: string[];
}

export interface PersonalSection {
  id: "saved_changes" | "closing_on_your_list" | "new_for_you" | "keep_learning" | "actions";
  heading: string;
  items: PersonalItem[];
  /** Said out loud when empty. */
  emptyText: string;
}

export interface PersonalEdition {
  date: string;
  sections: PersonalSection[];
  /** True when every section is empty. */
  nothingToday: boolean;
  /** What the person has not told us that would improve this page. Unknown stays unknown. */
  missing: string[];
}

const leftText = (n: number) => (n === 0 ? "closes today" : n === 1 ? "closes tomorrow" : `closes in ${n} days`);

export function compilePersonalToday(input: NewsroomInput, result: NewsroomResult, ctx: TodayContext): PersonalEdition {
  const mine = new Set([...ctx.savedIds, ...ctx.trackedIds]);
  const oppById = new Map(input.opportunities.map((o) => [o.id, o]));
  const missing: string[] = [];
  if (!ctx.country) missing.push("Add your country so Today can check each listing's country list against it.");
  if (ctx.fields.length === 0) missing.push("Add your field of study to narrow new opportunities.");
  if (!ctx.careerGoalRoleId) missing.push("Pick a career goal to get learning recommendations tied to a role.");

  // 1. recorded changes on listings the person saved or is applying to
  const saved_changes: PersonalItem[] = result.items
    .filter((it) => it.franchise === "verified_change" && it.cycleId && mine.has(it.cycleId))
    .map((it) => ({
      id: it.draft.slug, title: it.draft.headline.text, detail: it.draft.summary.text, href: `/newsroom/${it.draft.slug}`,
      reasons: [ctx.trackedIds.includes(it.cycleId!) ? "You are tracking an application for this listing." : "You saved this listing."], refs: it.draft.facts.map((f) => f.ref),
    }));

  // 2. deadlines on the person's own list (any confirmed deadline in the next two weeks)
  const closing_on_your_list: PersonalItem[] = closingSoonListings(input)
    .filter((l) => mine.has(l.o.id))
    .map((l) => ({
      id: l.o.id, title: l.listing.display, detail: `Deadline ${l.deadline!.display} (${leftText(dayNo(l.o.deadline) - dayNo(input.date))}).`, href: programmePath(l.o),
      reasons: [ctx.trackedIds.includes(l.o.id) ? "You are tracking an application for this listing." : "You saved this listing."], refs: [l.listing.ref, l.deadline!.ref],
    }));

  // 3. newly verified, filtered by what the person told us
  const new_for_you: PersonalItem[] = [];
  for (const it of result.items.filter((x) => x.franchise === "new_opportunity" && x.cycleId && !mine.has(x.cycleId))) {
    const o = oppById.get(it.cycleId!);
    if (!o) continue;
    const reasons: string[] = [];
    if (ctx.country) {
      const c = o.eligibility.countries;
      if (c !== "any" && !c.map((x) => x.toUpperCase()).includes(ctx.country)) continue; // the listing names countries and yours is not among them
      reasons.push(c === "any" ? "The listing is open to applicants from any country." : "Your country is on the listing's country list.");
    } else reasons.push("Eligibility depends on your country, which you have not set.");
    if (ctx.fields.length) {
      if (!o.fields.includes("any") && !o.fields.some((f) => ctx.fields.includes(f))) continue;
      reasons.push("It matches a field you chose.");
    }
    if (ctx.goals.length) {
      if (!o.type || !ctx.goals.includes(o.type)) continue;
      reasons.push("It is a kind of opportunity you said you want.");
    }
    reasons.push("The provider decides eligibility; check the official page.");
    new_for_you.push({ id: it.draft.slug, title: it.draft.headline.text, detail: it.draft.summary.text, href: `/newsroom/${it.draft.slug}`, reasons, refs: it.draft.facts.map((f) => f.ref) });
  }

  // 4. learning from the person's own learning state
  const keep_learning: PersonalItem[] = [];
  const done = new Set(ctx.completedCourseSlugs);
  for (const slug of ctx.enrolledCourseSlugs.filter((s) => !done.has(s)).slice(0, 3)) {
    const c = input.courses.find((x) => x.slug === slug);
    if (c) keep_learning.push({ id: `continue:${slug}`, title: `Continue: ${c.title}`, detail: "You started this course and have not completed it.", href: `/app/learn/${slug}`, reasons: ["You are enrolled."], refs: [`course:${slug}`] });
  }
  if (ctx.careerGoalRoleId) {
    const path = [...input.paths].sort((a, b) => a.id.localeCompare(b.id)).find((p) => p.roles.includes(ctx.careerGoalRoleId!));
    // the first required step the person has not started, among courses that exist in the catalogue (a step with no published course cannot be linked)
    const known = new Set(input.courses.map((x) => x.slug));
    const next = path?.steps.find((s) => !s.optional && known.has(s.course) && !done.has(s.course) && !ctx.enrolledCourseSlugs.includes(s.course));
    const c = next ? input.courses.find((x) => x.slug === next.course) : undefined;
    if (path && next && c) keep_learning.push({ id: `next:${path.id}:${next.course}`, title: `Next on your path: ${c.title}`, detail: `First course you have not started on the path "${path.title}".`, href: `/learn/${c.slug}`, reasons: ["It is on a learning path for your career goal."], refs: [`path:${path.id}`, `course:${c.slug}`] });
  }

  // 5. at most three actions, from the sections above, most urgent first
  const actions: PersonalItem[] = [
    ...closing_on_your_list.map((x) => ({ ...x, id: `act:${x.id}`, title: `Finish your application: ${x.title}`, reasons: [...x.reasons, "Its deadline is within two weeks."] })),
    ...saved_changes.map((x) => ({ ...x, id: `act:${x.id}`, title: `Re-read before you apply: ${x.title}`, reasons: [...x.reasons, "A change to it was recorded."] })),
    ...keep_learning.map((x) => ({ ...x, id: `act:${x.id}` })),
  ].slice(0, 3);

  const sections: PersonalSection[] = [
    { id: "saved_changes", heading: "Changed on your list", items: saved_changes, emptyText: "No recorded changes to the listings you saved or are tracking." },
    { id: "closing_on_your_list", heading: "Closing soon on your list", items: closing_on_your_list, emptyText: "None of your saved or tracked listings has a confirmed deadline in the next two weeks." },
    { id: "new_for_you", heading: "Newly checked for you", items: new_for_you, emptyText: "Nothing newly checked matches what you told us today." },
    { id: "keep_learning", heading: "Keep learning", items: keep_learning, emptyText: "No learning recommendation: you have no course in progress and no career goal with a learning path." },
    { id: "actions", heading: "Recommended actions", items: actions, emptyText: "No action is recommended today." },
  ];
  return { date: input.date, sections, nothingToday: sections.every((s) => s.items.length === 0), missing };
}

export { listingFacts };
