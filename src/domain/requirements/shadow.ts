import type { ResolvedRequirement } from "./types";

/**
 * Shadow mode: run the legacy readiness and the new resolver side by side, show users only ONE, and record where they
 * differ by CATEGORY. No ids, no values, no personal data: only the category name.
 */
export type LegacyStatus = "covered" | "in-progress" | "uncertain" | "missing";
export interface LegacyItem {
  doc: string;
  status: LegacyStatus;
}

export type MismatchCategory =
  | "legacy_covered_new_missing"
  | "legacy_missing_new_satisfied"
  | "legacy_covered_new_verify"
  | "legacy_uncertain_new_satisfied"
  | "legacy_inprogress_new_missing"
  | "legacy_missing_new_verify";

export interface Mismatch {
  doc: string;
  category: MismatchCategory;
}

const group = (s: ResolvedRequirement["status"]) => (s === "satisfied" ? "satisfied" : s === "needs_verification" ? "verify" : s === "incomplete" ? "incomplete" : "missing");

export function compareResolvers(legacy: LegacyItem[], resolved: ResolvedRequirement[]): Mismatch[] {
  const out: Mismatch[] = [];
  for (const l of legacy) {
    const r = resolved.find((x) => x.requirement.layer === "opportunity" && x.requirement.doc === l.doc && x.requirement.scope === "scholarship");
    if (!r) continue;
    const n = group(r.status);
    const cat: MismatchCategory | null =
      l.status === "covered" && n === "missing" ? "legacy_covered_new_missing"
      : l.status === "covered" && n === "verify" ? "legacy_covered_new_verify"
      : l.status === "missing" && n === "satisfied" ? "legacy_missing_new_satisfied"
      : l.status === "missing" && n === "verify" ? "legacy_missing_new_verify"
      : l.status === "uncertain" && n === "satisfied" ? "legacy_uncertain_new_satisfied"
      : l.status === "in-progress" && n === "missing" ? "legacy_inprogress_new_missing"
      : null;
    if (cat) out.push({ doc: l.doc, category: cat });
  }
  return out;
}

/** Event names are [a-z0-9_] and at most 40 chars. */
export const shadowEventName = (c: MismatchCategory) => `shadow_${c}`.slice(0, 40);
