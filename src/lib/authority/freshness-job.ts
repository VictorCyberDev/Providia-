import type { SupabaseClient } from "@supabase/supabase-js";
import { assessFreshness, type FreshnessState } from "@/domain/authority/freshness";
import { changeFacts, courseFact, opportunityFacts, pathFact, roleFact, simulationFact, skillFact } from "@/domain/authority/facts";
import type { FactSnapshot } from "@/domain/authority/types";
import type { NewsroomInput } from "@/domain/today/types";
import { loadPublishedRefs } from "./store";

/**
 * The live fact universe: every fact the compilers could cite right now, keyed by ref. Built from the same records the compilers
 * read, with the same functions, so a fingerprint here equals the fingerprint an asset stored if and only if the fact did not change.
 */
export function currentFactIndex(input: NewsroomInput): Map<string, FactSnapshot> {
  const m = new Map<string, FactSnapshot>();
  const put = (f: FactSnapshot | null) => f && m.set(f.ref, f);
  for (const o of input.opportunities) {
    for (const f of opportunityFacts(o)) put(f);
    for (const c of changeFacts(o)) put(c.fact);
  }
  for (const fw of input.frameworks) {
    for (const s of fw.skills) put(skillFact(fw, s.id));
    for (const r of fw.roles) put(roleFact(fw, r.id));
  }
  for (const c of input.courses) put(courseFact(c));
  for (const p of input.paths) put(pathFact(p, null));
  for (const s of input.simulations) put(simulationFact(s));
  return m;
}

export interface FreshnessJobReport {
  date: string;
  checked: number;
  counts: Record<FreshnessState, number>;
  attention: Array<{ slug: string; state: FreshnessState; reasons: string[] }>;
}

/**
 * Assesses every published compiled asset against the live facts. `needs_update` assets are picked up by the next compile (the
 * planner sees the changed fingerprint and plans an update); `stale` ones are reported so a person can re-check the source.
 * Edition scan facts (a computed record of one day) and demand facts are not source facts, so they never make an asset stale.
 */
export async function freshnessJob(db: SupabaseClient, input: NewsroomInput): Promise<FreshnessJobReport> {
  const index = currentFactIndex(input);
  const published = await loadPublishedRefs(db);
  const counts: Record<FreshnessState, number> = { fresh: 0, stale: 0, needs_update: 0 };
  const attention: FreshnessJobReport["attention"] = [];
  for (const p of published) {
    const refs = p.refs.filter((r) => r.kind !== "authority_asset" && r.kind !== "demand_object");
    const rep = assessFreshness(refs, index, input.date);
    counts[rep.state]++;
    if (rep.state !== "fresh") attention.push({ slug: p.slug, state: rep.state, reasons: rep.reasons.slice(0, 5) });
  }
  return { date: input.date, checked: published.length, counts, attention };
}
