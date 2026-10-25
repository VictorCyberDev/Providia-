import { displayDate } from "./facts";
import { factualTokens, unionTokens } from "./tokens";
import type { AssetDraft, Block, FactSnapshot, TextSegment, Violation } from "./types";

/**
 * Claim-trace validator (M20). FAILS an asset in which any factual statement has no trace to a source record.
 *
 * Rules, all mechanical:
 *  1. Every `claim` segment (headline, summary, block intros) has at least one trace, and each trace names a fact the asset declares.
 *  2. Every factual token in a claim (number, date part, currency, month, URL) appears in a traced fact's value/display/label, or is
 *     listed in the claim's `derived` (a value the compiler computed from those facts, e.g. a count). A claim cannot say anything
 *     its facts do not.
 *  3. Every `label` segment (headings and other static text) contains NO factual token.
 *  4. Every block row cites facts the asset declares and its cells carry only tokens from those facts (or `derived`).
 *  5. Optionally every trace must resolve to a known source record (`resolve`), e.g. a row in content_sources / the live fact index.
 */
export interface ValidateOptions {
  /** Returns false for a fact ref that does not resolve to a real, current source record. */
  resolve?: (ref: string) => boolean;
}

const tokensOfFact = (f: FactSnapshot): Set<string> => unionTokens([f.value, f.display, f.label, f.sourceUrl, f.path, f.checkedAt, f.checkedAt ? displayDate(f.checkedAt) : null]);

function segmentsOf(draft: AssetDraft): Array<{ where: string; seg: TextSegment }> {
  const out: Array<{ where: string; seg: TextSegment }> = [
    { where: "headline", seg: draft.headline },
    { where: "summary", seg: draft.summary },
  ];
  for (const b of draft.blocks) {
    out.push({ where: `block:${b.id}:heading`, seg: b.heading });
    if (b.intro) out.push({ where: `block:${b.id}:intro`, seg: b.intro });
  }
  return out;
}

export function validateSegment(where: string, seg: TextSegment, facts: Map<string, FactSnapshot>, opts: ValidateOptions = {}): Violation[] {
  const v: Violation[] = [];
  if (!seg.text.trim()) v.push({ code: "empty_segment", where, detail: "text is empty" });
  if (seg.kind === "label") {
    if (seg.traces.length) v.push({ code: "label_has_factual_token", where, detail: "a label cannot carry traces; make it a claim" });
    const bad = [...factualTokens(seg.text)];
    if (bad.length) v.push({ code: "label_has_factual_token", where, detail: `label contains factual tokens (${bad.join(", ")}); a statement of fact must be a traced claim` });
    return v;
  }
  if (seg.traces.length === 0) {
    v.push({ code: "claim_untraced", where, detail: `claim has no trace to a source record: "${seg.text.slice(0, 80)}"` });
    return v;
  }
  const traced: FactSnapshot[] = [];
  for (const ref of seg.traces) {
    const f = facts.get(ref);
    if (!f) v.push({ code: "trace_unknown_ref", where, detail: `trace ${ref} is not a fact of this asset` });
    else {
      traced.push(f);
      if (opts.resolve && !opts.resolve(ref)) v.push({ code: "trace_unresolved", where, detail: `trace ${ref} does not resolve to a current source record` });
    }
  }
  if (traced.length) {
    const allowed = new Set<string>();
    for (const f of traced) for (const t of tokensOfFact(f)) allowed.add(t);
    for (const d of seg.derived ?? []) for (const t of factualTokens(d)) allowed.add(t);
    const unsupported = [...factualTokens(seg.text)].filter((t) => !allowed.has(t));
    if (unsupported.length) v.push({ code: "claim_token_unsupported", where, detail: `claim says ${unsupported.join(", ")}, which none of its traced facts contain` });
  }
  return v;
}

function validateBlock(b: Block, facts: Map<string, FactSnapshot>, opts: ValidateOptions): Violation[] {
  const v: Violation[] = [];
  b.rows.forEach((row, i) => {
    const where = `block:${b.id}:row:${i}`;
    if (row.refs.length === 0) {
      v.push({ code: "row_untraced", where, detail: "row cites no fact" });
      return;
    }
    const traced: FactSnapshot[] = [];
    for (const ref of row.refs) {
      const f = facts.get(ref);
      if (!f) v.push({ code: "row_untraced", where, detail: `row cites ${ref}, which is not a fact of this asset` });
      else {
        traced.push(f);
        if (opts.resolve && !opts.resolve(ref)) v.push({ code: "trace_unresolved", where, detail: `row cites ${ref}, which does not resolve to a current source record` });
      }
    }
    const allowed = new Set<string>();
    for (const f of traced) for (const t of tokensOfFact(f)) allowed.add(t);
    for (const d of row.derived ?? []) for (const t of factualTokens(d)) allowed.add(t);
    for (const [k, cell] of Object.entries(row.cells)) {
      if (cell === null || typeof cell === "boolean") continue;
      const unsupported = [...factualTokens(String(cell))].filter((t) => !allowed.has(t));
      if (unsupported.length) v.push({ code: "row_token_unsupported", where: `${where}:${k}`, detail: `cell says ${unsupported.join(", ")}, which none of the row's facts contain` });
    }
  });
  return v;
}

export function validateAsset(draft: AssetDraft, opts: ValidateOptions = {}): { ok: boolean; violations: Violation[] } {
  const violations: Violation[] = [];
  if (draft.facts.length === 0) violations.push({ code: "no_facts", where: "asset", detail: "an asset with no facts has nothing to trace to" });
  const facts = new Map<string, FactSnapshot>();
  for (const f of draft.facts) {
    if (facts.has(f.ref)) violations.push({ code: "duplicate_fact_ref", where: "facts", detail: f.ref });
    facts.set(f.ref, f);
  }
  const ids = new Set<string>();
  const all = segmentsOf(draft);
  for (const { where, seg } of all) {
    if (ids.has(seg.id)) violations.push({ code: "duplicate_segment_id", where, detail: seg.id });
    ids.add(seg.id);
    violations.push(...validateSegment(where, seg, facts, opts));
  }
  for (const b of draft.blocks) violations.push(...validateBlock(b, facts, opts));
  for (const l of draft.links) {
    if (!/^\/[A-Za-z0-9/_\-.#?=&%]*$/.test(l.path) || l.path.length > 300 || !l.anchor.trim()) violations.push({ code: "bad_link", where: `link:${l.path}`, detail: "links must be site-relative paths with anchor text" });
  }
  return { ok: violations.length === 0, violations };
}
