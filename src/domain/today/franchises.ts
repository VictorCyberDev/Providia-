import type { Opportunity } from "@/data/types";
import { block, claim, draftOf, FactPool, label, row, slugOf } from "@/domain/authority/build";
import { courseFact, demandFact, displayDate, FIELD_LABEL, changeFacts, isoDay, opportunityFacts, pathFact, programmePath, roleFact, simulationFact, skillFact } from "@/domain/authority/facts";
import { sha256Hex } from "@/domain/authority/tokens";
import type { AssetDraft, AssetLink, Block, FactSnapshot } from "@/domain/authority/types";
import type { CareerFramework, Role, Skill } from "@/domain/career/types";
import type { CompiledItem, CourseInput, DemandInput, NewsroomInput } from "./types";
import { WINDOWS } from "./types";

/**
 * The franchise compilers (M21). Each is a pure function: NewsroomInput -> typed items. Inputs are verified facts (per-field
 * verification checks, recorded changes), growth demand objects, the authored career framework, courses, paths and simulations.
 * They never invent a verification event or a change: a change item exists only because a `changed` check with a date is on
 * record; "newly verified" means the listing's own lastVerified date falls in the window (it does not claim the listing is new
 * to the web). If a franchise has nothing real to say today it returns no item.
 */
const DAY = 86_400_000;
export const dayNo = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const hashInt = (s: string) => parseInt(sha256Hex(s).slice(0, 8), 16);
export const isOpen = (o: Opportunity, date: string) => o.trust === "verified" && o.deadline >= date && (!o.opens || o.opens <= date);

const byRef = (facts: FactSnapshot[], cycleId: string, field: string) => facts.find((f) => f.ref === `fact:${cycleId}:${field}`) ?? null;

export interface ListingFacts {
  o: Opportunity;
  all: FactSnapshot[];
  listing: FactSnapshot;
  verified: FactSnapshot;
  deadline: FactSnapshot | null;
  funding: FactSnapshot | null;
  eligibility: FactSnapshot | null;
  provider: FactSnapshot | null;
  official: FactSnapshot | null;
  requirements: FactSnapshot | null;
}

/** A verified listing with its confirmed facts, or null when it cannot be a public subject (warning, unverified, no title fact). */
export function listingFacts(o: Opportunity): ListingFacts | null {
  const all = opportunityFacts(o);
  const listing = byRef(all, o.id, "listing");
  const verified = byRef(all, o.id, "verified");
  if (!listing || !verified) return null;
  return {
    o, all, listing, verified,
    deadline: byRef(all, o.id, "deadline"), funding: byRef(all, o.id, "funding"), eligibility: byRef(all, o.id, "eligibility"),
    provider: byRef(all, o.id, "provider"), official: byRef(all, o.id, "officialSource"), requirements: byRef(all, o.id, "requirements"),
  };
}

const daysLeftText = (n: number) => (n === 0 ? "closes today" : n === 1 ? "closes tomorrow" : `closes in ${n} days`);

function cardAndProvenance(l: ListingFacts, pool: FactPool, id: string): Block[] {
  const used = [l.listing, l.provider, l.deadline, l.funding, l.eligibility, l.official];
  const refs = pool.use(...used);
  const card = block(`${id}-card`, "opportunity_card", "The opportunity", [
    row(refs, {
      title: l.listing.display, organiser: l.provider?.display ?? null, deadline: l.deadline?.display ?? null,
      funding: l.funding?.display ?? null, eligibility: l.eligibility?.display ?? null, officialPage: l.official?.display ?? null,
    }, { path: programmePath(l.o) }),
  ]);
  const prov = block(`${id}-prov`, "provenance", "Where this comes from", [l.verified, ...used.filter((f): f is FactSnapshot => Boolean(f))].map((f) => {
    pool.use(f);
    return row([f.ref], { field: f.label, checked: f.checkedAt ? displayDate(f.checkedAt) : null, source: f.sourceUrl });
  }));
  return [card, prov];
}

function summaryOf(l: ListingFacts, pool: FactPool, id: string) {
  const parts: Array<[string, FactSnapshot]> = [];
  if (l.deadline) parts.push([`Deadline: ${l.deadline.display}.`, l.deadline]);
  if (l.funding) parts.push([`Funding: ${l.funding.display}.`, l.funding]);
  if (l.provider) parts.push([`Run by ${l.provider.display}.`, l.provider]);
  if (parts.length === 0) return claim(id, `Providia confirmed this listing on ${l.verified.display}. Details that were not confirmed are shown as not confirmed.`, pool.use(l.verified));
  return claim(id, parts.map((p) => p[0]).join(" "), pool.use(...parts.map((p) => p[1])));
}

const itemLinks = (l: ListingFacts): AssetLink[] => [{ path: programmePath(l.o), anchor: l.listing.display, rel: "source" }];

// ───────────────────────── New Opportunity ─────────────────────────
export function compileNewOpportunities(input: NewsroomInput): CompiledItem[] {
  const out: Array<{ l: ListingFacts; item: CompiledItem; verifiedOn: string }> = [];
  for (const o of input.opportunities) {
    const l = listingFacts(o);
    if (!l || !isOpen(o, input.date)) continue;
    const verifiedOn = isoDay(o.lastVerified)!;
    const age = dayNo(input.date) - dayNo(verifiedOn);
    if (age < 0 || age > WINDOWS.newDays) continue;
    const pool = new FactPool();
    const slug = slugOf("new", o.id, sha256Hex);
    const blocks = [...cardAndProvenance(l, pool, "n")];
    const req = checklistBlock(l, pool, "n");
    if (req) blocks.splice(1, 0, req);
    const draft = draftOf({
      slug, kind: "newsroom_item", franchise: "new_opportunity", entityKey: `opportunity:${o.id}`, topicKey: "new_opportunity", editionDate: input.date,
      headline: claim("headline", `${l.listing.display}: confirmed on its official page on ${l.verified.display}`, pool.use(l.listing, l.verified)),
      summary: summaryOf(l, pool, "summary"), blocks, pool, links: itemLinks(l),
    });
    out.push({ l, verifiedOn, item: { franchise: "new_opportunity", draft, newsworthy: true, cycleId: o.id } });
  }
  return out
    .sort((a, b) => b.verifiedOn.localeCompare(a.verifiedOn) || (a.l.deadline?.value ?? "9999").localeCompare(b.l.deadline?.value ?? "9999") || a.l.o.id.localeCompare(b.l.o.id))
    .slice(0, WINDOWS.maxNew)
    .map((x) => x.item);
}

function checklistBlock(l: ListingFacts, pool: FactPool, id: string): Block | null {
  if (!l.requirements) return null;
  const parsed = JSON.parse(l.requirements.value ?? "{}") as { confirmed?: Array<[string, string]>; unconfirmedCount?: number };
  const confirmed = parsed.confirmed ?? [];
  if (confirmed.length === 0) return null;
  const refs = pool.use(l.requirements);
  const n = parsed.unconfirmedCount ?? 0;
  return block(
    `${id}-req`, "checklist", "Confirmed requirements",
    confirmed.map(([doc, text]) => row(refs, { requirement: text, document: doc })),
    n > 0 ? claim(`${id}-req-intro`, `${n} more ${n === 1 ? "requirement is" : "requirements are"} not confirmed. Check the official page.`, refs, [String(n)]) : undefined,
  );
}

// ───────────────────────── Verified Change ─────────────────────────
export function compileVerifiedChanges(input: NewsroomInput): CompiledItem[] {
  const found: Array<{ when: string; item: CompiledItem; id: string }> = [];
  for (const o of input.opportunities) {
    const l = listingFacts(o);
    if (!l) continue;
    for (const c of changeFacts(o)) {
      const age = dayNo(input.date) - dayNo(c.when);
      if (age < 0 || age > WINDOWS.changeDays) continue;
      const pool = new FactPool();
      const fieldWord = FIELD_LABEL[c.field];
      const evidence = o.verification?.[c.field]?.evidence?.trim() || null;
      const fact = c.fact;
      const refs = pool.use(l.listing, fact);
      const slug = slugOf("change", `${o.id}-${c.field}-${c.when}`, sha256Hex);
      const draft = draftOf({
        slug, kind: "newsroom_item", franchise: "verified_change", entityKey: `change:${fact.ref}`, topicKey: "verified_change", editionDate: input.date,
        headline: claim("headline", `${l.listing.display}: ${fieldWord} changed on the official page`, refs),
        summary: claim("summary", `Providia re-checked the official page on ${fact.display} and found the ${fieldWord} different from what it had recorded. Open the listing for the current details.`, pool.use(fact)),
        blocks: [
          block("c-hist", "change_history", "What changed", [row([fact.ref, l.listing.ref], { field: fieldWord, recorded: fact.display, status: "changed", evidence }, { path: programmePath(o) })]),
          block("c-prov", "provenance", "Where this comes from", [row([fact.ref], { field: fact.label, checked: displayDate(c.when), source: fact.sourceUrl })]),
        ],
        pool, links: itemLinks(l),
      });
      found.push({ when: c.when, id: fact.ref, item: { franchise: "verified_change", draft, newsworthy: true, cycleId: o.id } });
    }
  }
  return found.sort((a, b) => b.when.localeCompare(a.when) || a.id.localeCompare(b.id)).slice(0, WINDOWS.maxChanges).map((x) => x.item);
}

// ───────────────────────── Closing Soon ─────────────────────────
export function closingSoonListings(input: NewsroomInput): ListingFacts[] {
  const until = dayNo(input.date) + WINDOWS.closingDays;
  return input.opportunities
    .map(listingFacts)
    .filter((l): l is ListingFacts => Boolean(l && l.deadline && isOpen(l.o, input.date) && dayNo(l.o.deadline) <= until))
    .sort((a, b) => a.o.deadline.localeCompare(b.o.deadline) || a.o.id.localeCompare(b.o.id))
    .slice(0, WINDOWS.maxClosing);
}

export function compileClosingSoon(input: NewsroomInput, scan: FactSnapshot): CompiledItem[] {
  const list = closingSoonListings(input);
  if (list.length === 0) return [];
  const pool = new FactPool();
  pool.use(scan);
  const rows = list.map((l) => {
    const left = dayNo(l.o.deadline) - dayNo(input.date);
    const refs = pool.use(l.listing, l.deadline, l.provider);
    return row(refs, { opportunity: l.listing.display, deadline: l.deadline!.display, timeLeft: daysLeftText(left), organiser: l.provider?.display ?? null }, { derived: [String(left)], path: programmePath(l.o) });
  });
  const first = list[0]!;
  const n = list.length;
  const draft = draftOf({
    slug: `closing-soon-${input.date}`, kind: "newsroom_item", franchise: "closing_soon", entityKey: `edition:${input.date}`, topicKey: "closing_soon", editionDate: input.date,
    headline: claim("headline", `${n} verified ${n === 1 ? "opportunity closes" : "opportunities close"} in the next ${WINDOWS.closingDays} days`, [scan.ref, ...list.map((l) => l.deadline!.ref)], [String(n), String(WINDOWS.closingDays)]),
    summary: claim("summary", `Earliest deadline: ${first.deadline!.display} (${first.listing.display}).`, pool.use(first.deadline, first.listing)),
    blocks: [
      block("cs-table", "deadline_table", "Deadlines, earliest first", rows),
      block("cs-prov", "provenance", "Where this comes from", list.flatMap((l) => [l.deadline!].map((f) => row([f.ref], { field: `${f.label}: ${l.listing.display}`, checked: f.checkedAt ? displayDate(f.checkedAt) : null, source: f.sourceUrl })))),
    ],
    pool, links: list.map((l) => ({ path: programmePath(l.o), anchor: l.listing.display, rel: "source" as const })),
  });
  // listing refs used in the provenance rows must be declared; they are, via pool.use above
  return [{ franchise: "closing_soon", draft, newsworthy: true }];
}

// ───────────────────────── Opportunity of the Day ─────────────────────────
export function compileOpportunityOfTheDay(input: NewsroomInput): CompiledItem[] {
  const pool0 = input.opportunities
    .map(listingFacts)
    .filter((l): l is ListingFacts => Boolean(l && l.deadline && l.funding && !l.o.sponsored && isOpen(l.o, input.date) && dayNo(l.o.deadline) - dayNo(input.date) >= WINDOWS.minDaysForSpotlight))
    .sort((a, b) => a.o.id.localeCompare(b.o.id));
  if (pool0.length === 0) return [];
  const l = pool0[hashInt(`otd|${input.date}`) % pool0.length]!;
  const pool = new FactPool();
  const blocks: Block[] = [
    block("otd-rule", "prose", "How this was chosen: verified, open, not sponsored, at least three days left, rotated by date", []),
    ...cardAndProvenance(l, pool, "otd"),
  ];
  const req = checklistBlock(l, pool, "otd");
  if (req) blocks.splice(2, 0, req);
  const draft = draftOf({
    slug: `opportunity-of-the-day-${input.date}`, kind: "newsroom_item", franchise: "opportunity_of_the_day", entityKey: `edition:${input.date}`, topicKey: "opportunity_of_the_day", editionDate: input.date,
    headline: claim("headline", `Opportunity of the day: ${l.listing.display}`, pool.use(l.listing)),
    summary: summaryOf(l, pool, "summary"), blocks, pool, links: itemLinks(l),
  });
  return [{ franchise: "opportunity_of_the_day", draft, newsworthy: false, cycleId: l.o.id }];
}

// ───────────────────────── career framework helpers ─────────────────────────
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w)));
const subsetOf = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every((w) => b.has(w));
const rank = { core: 0, important: 1, supporting: 2 } as const;

function usableDemand(d: DemandInput[]): DemandInput[] {
  return d.filter((x) => x.priorityScore !== null && (x.distinctUsers ?? 0) >= 5).sort((a, b) => b.priorityScore! - a.priorityScore! || a.id.localeCompare(b.id));
}
const allSkills = (fws: CareerFramework[]) => fws.flatMap((fw) => fw.skills.map((s) => ({ fw, s })));
const allRoles = (fws: CareerFramework[]) => fws.flatMap((fw) => fw.roles.map((r) => ({ fw, r })));
const taughtBy = (courses: CourseInput[], skillId: string) => courses.filter((c) => c.skills.some((s) => s.skill === skillId)).sort((a, b) => a.slug.localeCompare(b.slug));

// ───────────────────────── Career Question ─────────────────────────
export function compileCareerQuestion(input: NewsroomInput): CompiledItem[] {
  for (const d of usableDemand(input.demand)) {
    const iw = words(d.intent);
    const hit = allRoles(input.frameworks).filter(({ r }) => subsetOf(words(r.name), iw)).sort((a, b) => a.r.id.localeCompare(b.r.id))[0];
    if (!hit) continue;
    const { fw, r } = hit;
    const rf = roleFact(fw, r.id);
    if (!rf) continue;
    const pool = new FactPool();
    const dem = demandFact({ id: d.id, intent: d.intent, audience: d.audience, geography: d.geography, lifecycleStage: d.lifecycleStage });
    const reqs = [...r.requirements].sort((a, b) => rank[a.importance] - rank[b.importance] || a.skill.localeCompare(b.skill));
    const rows = reqs.flatMap((q) => {
      const sf = skillFact(fw, q.skill);
      if (!sf) return [];
      const cs = taughtBy(input.courses, q.skill).slice(0, 3).map((c) => courseFact({ ...c }));
      const refs = pool.use(rf, sf, ...cs);
      return [row(refs, { skill: sf.display, importance: q.importance, targetLevel: q.target, why: q.why, coursesThatTeachIt: cs.length ? cs.map((c) => c.display).join("; ") : null })];
    });
    if (rows.length === 0) continue;
    pool.use(rf);
    const draft = draftOf({
      slug: slugOf("career-question", r.id, sha256Hex), kind: "newsroom_item", franchise: "career_question", entityKey: `role:${r.id}`, topicKey: "career_question", editionDate: input.date,
      headline: claim("headline", `Career question: what does a ${r.name} need?`, [rf.ref]),
      summary: claim("summary", r.summary, [rf.ref]),
      blocks: [
        block("cq-rule", "prose", "Providia's authored career framework. It is not labour-market data and says nothing about hiring or pay", [], claim("cq-demand", "People asked about this role on Providia.", pool.use(dem))),
        block("cq-skills", "skill_map", "What the role asks for", rows),
      ],
      pool,
    });
    return [{ franchise: "career_question", draft, newsworthy: false }];
  }
  return [];
}

// ───────────────────────── Skill Signal ─────────────────────────
export function compileSkillSignal(input: NewsroomInput): CompiledItem[] {
  const candidates = allSkills(input.frameworks)
    .filter(({ s }) => taughtBy(input.courses, s.id).length > 0 && allRoles(input.frameworks).some(({ r }) => r.requirements.some((q) => q.skill === s.id)))
    .sort((a, b) => a.s.id.localeCompare(b.s.id));
  if (candidates.length === 0) return [];
  let pick: { fw: CareerFramework; s: Skill } | undefined;
  for (const d of usableDemand(input.demand)) {
    const iw = words(d.intent);
    pick = candidates.find(({ s }) => subsetOf(words(s.name), iw));
    if (pick) break;
  }
  pick ??= candidates[hashInt(`skill|${input.date}`) % candidates.length]!;
  const { fw, s } = pick;
  const sf = skillFact(fw, s.id)!;
  const pool = new FactPool();
  pool.use(sf);
  const courseRows = taughtBy(input.courses, s.id).map((c) => {
    const cf = courseFact({ ...c });
    return row(pool.use(cf, sf), { kind: "course", name: cf.display, hours: `${c.estimatedHours} hours`, coversUpTo: c.skills.find((x) => x.skill === s.id)!.upTo }, { path: `/learn/${c.slug}` });
  });
  const roleRows = allRoles(input.frameworks).flatMap(({ fw: f2, r }) => {
    const q = r.requirements.find((x) => x.skill === s.id);
    const rf = q ? roleFact(f2, r.id) : null;
    return q && rf ? [row(pool.use(rf, sf), { kind: "role", name: rf.display, importance: q.importance, targetLevel: q.target, why: q.why })] : [];
  });
  const draft = draftOf({
    slug: slugOf("skill-signal", s.id, sha256Hex), kind: "newsroom_item", franchise: "skill_signal", entityKey: `skill:${s.id}`, topicKey: "skill_signal", editionDate: input.date,
    headline: claim("headline", `Skill signal: ${s.name}`, [sf.ref]),
    summary: claim("summary", s.summary, [sf.ref]),
    blocks: [block("ss-map", "skill_map", "Courses that teach it and roles that need it", [...courseRows, ...roleRows])],
    pool,
  });
  return [{ franchise: "skill_signal", draft, newsworthy: false }];
}

// ───────────────────────── Career Pathway ─────────────────────────
export function compileCareerPathway(input: NewsroomInput): CompiledItem[] {
  const paths = [...input.paths].sort((a, b) => a.id.localeCompare(b.id));
  if (paths.length === 0) return [];
  let p = undefined as (typeof paths)[number] | undefined;
  for (const d of usableDemand(input.demand)) {
    const iw = words(d.intent);
    p = paths.find((x) => subsetOf(words(x.title), iw));
    if (p) break;
  }
  p ??= paths[hashInt(`path|${input.date}`) % paths.length]!;
  const reviewed = input.courses.map((c) => isoDay(c.lastReviewed)).filter((x): x is string => Boolean(x)).sort().pop() ?? null;
  const pf = pathFact(p, reviewed);
  const pool = new FactPool();
  pool.use(pf);
  const rows = p.steps.map((st, i) => {
    const c = input.courses.find((x) => x.slug === st.course);
    const cf = c ? courseFact({ ...c }) : null;
    return row(pool.use(pf, cf), { step: i + 1, course: cf?.display ?? st.course, hours: c ? `${c.estimatedHours} hours` : null, optional: st.optional ?? false, milestone: st.milestone ?? null }, { derived: [String(i + 1)], path: c ? `/learn/${c.slug}` : undefined });
  });
  const draft = draftOf({
    slug: slugOf("career-pathway", p.id, sha256Hex), kind: "newsroom_item", franchise: "career_pathway", entityKey: `path:${p.id}`, topicKey: "career_pathway", editionDate: input.date,
    headline: claim("headline", `Career pathway: ${p.title}`, [pf.ref]),
    summary: claim("summary", p.summary, [pf.ref]),
    blocks: [block("cp-road", "roadmap", "The path, step by step", rows)],
    pool,
  });
  return [{ franchise: "career_pathway", draft, newsworthy: false }];
}

// ───────────────────────── Application Clinic ─────────────────────────
export function compileApplicationClinic(input: NewsroomInput): CompiledItem[] {
  const pool0 = input.opportunities
    .map(listingFacts)
    .filter((l): l is ListingFacts => Boolean(l && l.deadline && l.requirements && !l.o.sponsored && isOpen(l.o, input.date) && dayNo(l.o.deadline) - dayNo(input.date) >= WINDOWS.minDaysForSpotlight && l.o.requirements.filter((r) => r.status === "confirmed").length >= 2))
    .sort((a, b) => a.o.id.localeCompare(b.o.id));
  if (pool0.length === 0) return [];
  const l = pool0[hashInt(`clinic|${input.date}`) % pool0.length]!;
  const pool = new FactPool();
  const blocks = [...cardAndProvenance(l, pool, "ac")];
  const req = checklistBlock(l, pool, "ac")!;
  blocks.splice(1, 0, req);
  const draft = draftOf({
    slug: slugOf("application-clinic", l.o.id, sha256Hex), kind: "newsroom_item", franchise: "application_clinic", entityKey: `opportunity:${l.o.id}`, topicKey: "application_clinic", editionDate: input.date,
    headline: claim("headline", `Application clinic: ${l.listing.display}`, pool.use(l.listing)),
    summary: summaryOf(l, pool, "summary"), blocks, pool,
    links: [...itemLinks(l), { path: "/app/passport", anchor: "Application Passport", rel: "tool" }, { path: "/app/letters", anchor: "Letter builder", rel: "tool" }],
  });
  return [{ franchise: "application_clinic", draft, newsworthy: false, cycleId: l.o.id }];
}

// ───────────────────────── Work Simulation Spotlight ─────────────────────────
export function compileWorkSimulation(input: NewsroomInput): CompiledItem[] {
  const sims = [...input.simulations].sort((a, b) => a.id.localeCompare(b.id));
  if (sims.length === 0) return [];
  const s = sims[hashInt(`sim|${input.date}`) % sims.length]!;
  const sf = simulationFact(s);
  const pool = new FactPool();
  pool.use(sf);
  const skillNames = s.skills.map((id) => {
    const hit = allSkills(input.frameworks).find((x) => x.s.id === id);
    return hit ? { id, f: skillFact(hit.fw, id)! } : { id, f: null };
  });
  const refs = pool.use(sf, ...skillNames.map((x) => x.f));
  const draft = draftOf({
    slug: slugOf("work-simulation", s.id, sha256Hex), kind: "newsroom_item", franchise: "work_simulation_spotlight", entityKey: `simulation:${s.id}`, topicKey: "work_simulation_spotlight", editionDate: input.date,
    headline: claim("headline", `Work simulation: ${s.title}`, [sf.ref]),
    summary: claim("summary", s.summary, [sf.ref]),
    blocks: [block("ws-brief", "simulation_brief", "What you would do", [row(refs, { simulation: s.title, minutes: `${s.estimatedMinutes} minutes`, skillsItCanEvidence: skillNames.map((x) => x.f?.display ?? x.id).join("; ") }, { path: sf.path })], claim("ws-notice", s.syntheticNotice, [sf.ref]))],
    pool, links: [{ path: sf.path!, anchor: "Try this simulation (sign in)", rel: "tool" }],
  });
  return [{ franchise: "work_simulation_spotlight", draft, newsworthy: false }];
}

export type { AssetDraft, Role };
