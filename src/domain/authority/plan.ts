import { validateAsset, type ValidateOptions } from "./trace";
import { utilityGate } from "./utility";
import { contentHash } from "./assemble";
import type { AssetDraft, AssetPlan, ExistingAsset } from "./types";

/**
 * Deterministic pure planner (M20): before any public asset is created, decide create | update | skip, with reasons.
 *
 *  1. The candidate must pass the utility gate and the claim-trace validator, else skip. (Nothing unsourced or generic is ever planned.)
 *  2. Is there a canonical asset for this entity + topic?
 *       retired         -> skip (an editor retired it; the planner never resurrects it)
 *       yes, a fact it rests on changed or vanished -> update
 *       yes, same facts -> skip (nothing new to say; never churn a page)
 *  3. No canonical asset: would a new page add unique utility, or is it keyword duplication?
 *       a different page of the same kind already says the same thing (headline similarity >= 0.8) -> skip, pointing at it
 *       otherwise -> create
 * No clock, no randomness, no I/O.
 */
export const DUPLICATE_SIMILARITY = 0.8;

const STOP = new Set(["the", "a", "an", "of", "for", "and", "to", "in", "on", "is", "are", "at", "by", "with", "your", "this", "that"]);
export const significantWords = (text: string): Set<string> => new Set(text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)));

export function similarity(a: string, b: string): number {
  const x = significantWords(a);
  const y = significantWords(b);
  if (x.size === 0 || y.size === 0) return 0;
  let inter = 0;
  for (const w of x) if (y.has(w)) inter++;
  return inter / (x.size + y.size - inter);
}

export function planAsset(candidate: AssetDraft, existing: readonly ExistingAsset[], opts: ValidateOptions = {}): AssetPlan {
  const skip = (reasons: string[], targetSlug: string | null = null): AssetPlan => ({ decision: "skip", reasons, targetSlug, changedRefs: [] });

  const utility = utilityGate(candidate);
  if (!utility.ok) return skip(["utility_gate_failed", ...utility.reasons]);
  const trace = validateAsset(candidate, opts);
  if (!trace.ok) return skip(["claim_trace_failed", ...trace.violations.slice(0, 5).map((v) => `${v.code}@${v.where}`)]);

  const canonical =
    existing.find((e) => e.entityKey === candidate.entityKey && e.topicKey === candidate.topicKey) ??
    existing.find((e) => e.slug === candidate.slug);
  if (canonical) {
    if (canonical.status === "retired") return skip(["canonical_retired"], canonical.slug);
    const latest = canonical.latest;
    if (!latest || !latest.published) return { decision: "update", reasons: ["canonical_has_no_published_version"], targetSlug: canonical.slug, changedRefs: [] };
    const have = new Map(latest.factRefs.map((f) => [f.ref, f.fingerprint]));
    const now = new Map(candidate.facts.map((f) => [f.ref, f.fingerprint]));
    const changed = [...now.keys()].filter((r) => have.has(r) && have.get(r) !== now.get(r)).sort();
    const added = [...now.keys()].filter((r) => !have.has(r)).sort();
    const removed = [...have.keys()].filter((r) => !now.has(r)).sort();
    if (changed.length || added.length || removed.length) {
      return {
        decision: "update",
        reasons: [
          ...(changed.length ? [`facts_changed:${changed.join(",")}`] : []),
          ...(added.length ? [`facts_added:${added.join(",")}`] : []),
          ...(removed.length ? [`facts_removed:${removed.join(",")}`] : []),
        ],
        targetSlug: canonical.slug,
        changedRefs: [...changed, ...added, ...removed],
      };
    }
    return skip([latest.contentHash === contentHash(candidate) ? "unchanged" : "canonical_exists_facts_unchanged"], canonical.slug);
  }

  // A dated publication (an edition, "closing soon" for a date) is unique by its date and the data of that day: two days with the same
  // wording are two pages with different facts, not keyword duplication.
  if (candidate.entityKey.startsWith("edition:")) return { decision: "create", reasons: ["dated_publication", `utility:${utility.advantages.join(",")}`], targetSlug: null, changedRefs: [] };

  const dup = existing
    .filter((e) => e.status === "active" && e.kind === candidate.kind)
    .map((e) => ({ e, s: similarity(e.headline, candidate.headline.text) }))
    .filter((x) => x.s >= DUPLICATE_SIMILARITY)
    .sort((a, b) => b.s - a.s || a.e.slug.localeCompare(b.e.slug))[0];
  if (dup) return skip([`keyword_duplicate_of:${dup.e.slug}`, "adds_no_unique_utility"], dup.e.slug);

  return { decision: "create", reasons: ["no_canonical_asset", `utility:${utility.advantages.join(",")}`], targetSlug: null, changedRefs: [] };
}
