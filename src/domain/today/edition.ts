import type { Opportunity } from "@/data/types";
import { block, claim, draftOf, FactPool, row, scanFact } from "@/domain/authority/build";
import { displayDate, programmePath } from "@/domain/authority/facts";
import { validateAsset } from "@/domain/authority/trace";
import { utilityGate } from "@/domain/authority/utility";
import type { AssetLink, Block, FactSnapshot } from "@/domain/authority/types";
import {
  closingSoonListings, compileApplicationClinic, compileCareerPathway, compileCareerQuestion, compileClosingSoon, compileNewOpportunities,
  compileOpportunityOfTheDay, compileSkillSignal, compileVerifiedChanges, compileWorkSimulation, dayNo, isOpen, listingFacts,
} from "./franchises";
import { FRANCHISE_INFO, SECTION_HEADING, WINDOWS, type CompiledEdition, type CompiledItem, type EditionSection, type Franchise, type NewsroomInput } from "./types";

/**
 * The newsroom compiler (M21): every franchise compiler, then the edition that indexes them.
 *
 * Honesty rules enforced here:
 *  - An item that fails the utility gate or the claim-trace validator is REJECTED (listed in `rejected`), never published.
 *  - The edition's counts come from the compiled items and the scan of the input, not from anywhere else.
 *  - If nothing was newly verified, nothing changed and nothing closes soon, the edition says so in a traced claim. A healthy day can
 *    have no news; evergreen spotlights are labelled as spotlights, not presented as news.
 */
export interface NewsroomResult {
  edition: CompiledEdition;
  items: CompiledItem[];
  rejected: Array<{ slug: string; franchise: Franchise; reasons: string[] }>;
}

const KIND_LABEL: Record<string, string> = {
  scholarship: "Scholarships", fellowship: "Fellowships", internship: "Internships", competition: "Competitions", research: "Research opportunities",
  graduate_program: "Graduate programmes", grant: "Grants", other: "Other opportunities",
};

function gated(items: CompiledItem[], rejected: NewsroomResult["rejected"], exclude: ReadonlySet<string>): CompiledItem[] {
  const out: CompiledItem[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const u = utilityGate(it.draft);
    const t = validateAsset(it.draft);
    if (exclude.has(it.draft.slug)) {
      // the planner decided this item gets no page of its own; the edition must not link to one
      rejected.push({ slug: it.draft.slug, franchise: it.franchise, reasons: ["excluded_by_planner"] });
      continue;
    }
    if (!u.ok || !t.ok || seen.has(it.draft.slug)) {
      rejected.push({ slug: it.draft.slug, franchise: it.franchise, reasons: [...(u.ok ? [] : u.reasons), ...t.violations.slice(0, 5).map((v) => `${v.code}@${v.where}`), ...(seen.has(it.draft.slug) ? ["duplicate_slug"] : [])] });
      continue;
    }
    seen.add(it.draft.slug);
    out.push(it);
  }
  return out;
}

export function compileNewsroom(input: NewsroomInput, opts: { exclude?: ReadonlySet<string> } = {}): NewsroomResult {
  const exclude = opts.exclude ?? new Set<string>();
  const rejected: NewsroomResult["rejected"] = [];
  const verifiedListings = input.opportunities.map(listingFacts).filter((l): l is NonNullable<typeof l> => Boolean(l));
  const open = verifiedListings.filter((l) => isOpen(l.o, input.date));

  // 1. news and spotlights
  const news = {
    new: gated(compileNewOpportunities(input), rejected, exclude),
    changes: gated(compileVerifiedChanges(input), rejected, exclude),
  };
  const closingCount = closingSoonListings(input).length;
  const scan: FactSnapshot = scanFact(input.date, { scanned: verifiedListings.length, open: open.length, newlyVerified: news.new.length, changed: news.changes.length, closingSoon: closingCount });
  const closing = gated(compileClosingSoon(input, scan), rejected, exclude);
  const spot = {
    otd: gated(compileOpportunityOfTheDay(input), rejected, exclude),
    question: gated(compileCareerQuestion(input), rejected, exclude),
    skill: gated(compileSkillSignal(input), rejected, exclude),
    pathway: gated(compileCareerPathway(input), rejected, exclude),
    clinic: gated(compileApplicationClinic(input), rejected, exclude),
    sim: gated(compileWorkSimulation(input), rejected, exclude),
  };

  // 2. sections: every one is present, empty ones are stated as empty
  const oppOf = new Map(input.opportunities.map((o) => [o.id, o]));
  const slugs = (xs: CompiledItem[], pred?: (o: Opportunity) => boolean) => xs.filter((x) => !pred || (x.cycleId && oppOf.get(x.cycleId) && pred(oppOf.get(x.cycleId)!))).map((x) => x.draft.slug);
  const sections: EditionSection[] = [
    { id: "new_verified", heading: SECTION_HEADING.newChecked, slugs: slugs(news.new) },
    { id: "new_funding", heading: SECTION_HEADING.newFunding, slugs: slugs(news.new, (o) => o.funding === "full" || o.funding === "stipend") },
    { id: "internships_fellowships", heading: SECTION_HEADING.internships, slugs: slugs(news.new, (o) => o.type === "internship" || o.type === "fellowship") },
    { id: "closing_soon", heading: SECTION_HEADING.closing, slugs: slugs(closing) },
    { id: "verified_changes", heading: SECTION_HEADING.changes, slugs: slugs(news.changes) },
    { id: "opportunity_of_the_day", heading: FRANCHISE_INFO.opportunity_of_the_day.title, slugs: slugs(spot.otd) },
    { id: "career_question", heading: FRANCHISE_INFO.career_question.title, slugs: slugs(spot.question) },
    { id: "skill_signal", heading: FRANCHISE_INFO.skill_signal.title, slugs: slugs(spot.skill) },
    { id: "career_pathway", heading: FRANCHISE_INFO.career_pathway.title, slugs: slugs(spot.pathway) },
    { id: "application_clinic", heading: FRANCHISE_INFO.application_clinic.title, slugs: slugs(spot.clinic) },
    { id: "work_simulation_spotlight", heading: FRANCHISE_INFO.work_simulation_spotlight.title, slugs: slugs(spot.sim) },
  ];
  const items = [...news.new, ...closing, ...news.changes, ...spot.otd, ...spot.question, ...spot.skill, ...spot.pathway, ...spot.clinic, ...spot.sim];
  const counts = { scanned: verifiedListings.length, newlyVerified: news.new.length, changed: news.changes.length, closingSoon: closing.length ? closingCount : 0, open: open.length };
  const noNews = counts.newlyVerified === 0 && counts.changed === 0 && counts.closingSoon === 0;

  // 3. the edition asset
  const pool = new FactPool();
  pool.use(scan);
  const blocks: Block[] = [];
  const links: AssetLink[] = [];

  if (counts.closingSoon > 0) {
    const rows = closingSoonListings(input).map((l) => {
      const left = dayNo(l.o.deadline) - dayNo(input.date);
      return row(pool.use(l.listing, l.deadline, l.provider), { opportunity: l.listing.display, deadline: l.deadline!.display, timeLeft: left === 0 ? "closes today" : left === 1 ? "closes tomorrow" : `closes in ${left} days`, organiser: l.provider?.display ?? null }, { derived: [String(left)], path: programmePath(l.o) });
    });
    blocks.push(block("e-closing", "deadline_table", SECTION_HEADING.closing, rows));
  }
  if (news.new.length) {
    const rows = news.new.map((it) => {
      const l = verifiedListings.find((x) => x.o.id === it.cycleId)!;
      return row(pool.use(l.listing, l.verified, l.deadline, l.funding), { opportunity: l.listing.display, checked: l.verified.display, deadline: l.deadline?.display ?? null, funding: l.funding?.display ?? null }, { path: programmePath(l.o) });
    });
    blocks.push(block("e-new", "deadline_table", SECTION_HEADING.newChecked, rows));
  }
  if (news.changes.length) {
    const rows = news.changes.map((it) => {
      const refs = pool.use(...it.draft.facts.filter((f) => f.kind === "change_event" || f.ref.endsWith(":listing")));
      const ch = it.draft.blocks.find((b) => b.type === "change_history")!.rows[0]!;
      return row(refs, { opportunity: it.draft.facts.find((f) => f.ref.endsWith(":listing"))!.display, field: ch.cells.field ?? null, recorded: ch.cells.recorded ?? null, status: "changed" }, { path: ch.path });
    });
    blocks.push(block("e-changes", "change_history", SECTION_HEADING.changes, rows));
  }
  if (open.length) {
    const groups = new Map<string, typeof open>();
    for (const l of open) groups.set(l.o.type ?? "other", [...(groups.get(l.o.type ?? "other") ?? []), l]);
    const rows = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([kind, ls]) => {
      const next = ls.filter((l) => l.deadline).sort((a, b) => a.o.deadline.localeCompare(b.o.deadline) || a.o.id.localeCompare(b.o.id))[0];
      return row(pool.use(...ls.map((l) => l.verified), next?.deadline), { type: KIND_LABEL[kind] ?? KIND_LABEL.other!, openNow: ls.length, nextConfirmedDeadline: next?.deadline?.display ?? null }, { derived: [String(ls.length)] });
    });
    blocks.push(block("e-inventory", "inventory_insight", "What is open right now", rows));
  }
  // table of contents: one row per item page, citing the item's own facts so the headline text is traceable
  const index = items.map((it) => {
    const refs = pool.use(...it.draft.facts);
    const member = sections.filter((s) => s.slugs.includes(it.draft.slug));
    const [primary, ...rest] = member;
    links.push({ path: `/newsroom/${it.draft.slug}`, anchor: it.draft.headline.text, rel: "related" });
    // `also` lists the other sections the same item belongs to (an item can be both newly verified and fully funded)
    return row(refs, { section: primary!.heading, also: rest.length ? rest.map((s) => s.heading).join(" | ") : null, headline: it.draft.headline.text }, { derived: it.draft.headline.derived, path: `/newsroom/${it.draft.slug}` });
  });
  if (index.length) blocks.push(block("e-index", "index", "In this edition", index));

  const dateText = displayDate(input.date);
  const headline = noNews
    ? claim("headline", `Providia Today, ${dateText}: nothing new was checked, nothing changed and nothing closes soon`, [scan.ref], [dateText])
    : claim("headline", `Providia Today, ${dateText}: ${counts.newlyVerified} newly checked, ${counts.changed} changed, ${counts.closingSoon} closing soon`, [scan.ref], [dateText, String(counts.newlyVerified), String(counts.changed), String(counts.closingSoon)]);
  const summary = noNews
    ? claim("summary", `Providia looked at ${counts.scanned} checked listings and found nothing new to report. ${counts.open} checked opportunities are open right now.`, [scan.ref], [String(counts.scanned), String(counts.open)])
    : claim("summary", `${counts.open} checked opportunities are open right now. Newly checked means the listing was confirmed on its official page in the last ${WINDOWS.newDays} days.`, [scan.ref], [String(counts.open), String(WINDOWS.newDays)]);

  const draft = draftOf({ slug: `today-${input.date}`, kind: "edition", franchise: "providia_today", entityKey: `edition:${input.date}`, topicKey: "providia_today", editionDate: input.date, headline, summary, blocks, pool, links });
  const edition: CompiledEdition = { date: input.date, draft, items, sections, noNews, counts };
  return { edition, items, rejected };
}
