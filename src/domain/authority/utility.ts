import { UTILITY_BLOCK_TYPES, type AssetDraft, type BlockType, type UtilityVerdict } from "./types";

/**
 * Utility gate (M20). A public asset must contain at least one meaningful Providia advantage: structured data nobody else
 * can copy from a search result because it comes from Providia's verified inventory, its change history, its provenance or its
 * authored curriculum. Prose alone never passes, and a block only counts when it carries real rows backed by facts that are
 * not merely demand signals (demand shows what people ask, it is not something Providia knows).
 */
export function utilityGate(draft: AssetDraft): UtilityVerdict {
  const reasons: string[] = [];
  const factKind = new Map(draft.facts.map((f) => [f.ref, f.kind]));
  const advantages: BlockType[] = [];
  const structured = draft.blocks.filter((b) => (UTILITY_BLOCK_TYPES as readonly string[]).includes(b.type));
  if (structured.length === 0) reasons.push("no structured data block: prose alone is not Providia utility");
  for (const b of structured) {
    if (b.rows.length === 0) {
      reasons.push(`block ${b.id} (${b.type}) has no rows`);
      continue;
    }
    const grounded = b.rows.some((r) => r.refs.some((ref) => {
      const k = factKind.get(ref);
      return k !== undefined && k !== "demand_object";
    }));
    if (!grounded) {
      reasons.push(`block ${b.id} (${b.type}) is not backed by any verified fact`);
      continue;
    }
    if (b.rows.every((r) => Object.values(r.cells).every((c) => c === null || c === ""))) {
      reasons.push(`block ${b.id} (${b.type}) rows are empty`);
      continue;
    }
    if (!advantages.includes(b.type)) advantages.push(b.type);
  }
  if (advantages.length === 0 && structured.length > 0) reasons.push("no block carries a usable, fact-backed row");
  return { ok: advantages.length > 0, advantages, reasons: advantages.length > 0 ? [] : reasons };
}
