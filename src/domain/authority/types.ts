/**
 * Authority Compiler model (M20). Pure types, no framework imports.
 *
 * An asset is built ONLY from fact snapshots. Every human-readable string in it is a TextSegment: either a `claim` (it states
 * something, so it must trace to one or more fact refs and may contain only tokens those facts contain) or a `label` (static
 * compiler text such as a heading, which must contain no factual token at all). Structured blocks carry the utility: rows whose
 * cells come from facts and cite them.
 */

export type FactKind = "opportunity_fact" | "change_event" | "career_framework" | "course" | "path" | "simulation" | "demand_object" | "authority_asset";

/** One verified fact (or recorded change, or authored curriculum record) at a point in time. */
export interface FactSnapshot {
  /** Stable id, e.g. `fact:<cycleId>:deadline`, `change:<cycleId>.<field>.<date>`, `career:skill:<id>`. */
  ref: string;
  kind: FactKind;
  /** What it is, in plain words ("Deadline"). */
  label: string;
  /** Machine value (ISO date, url, amount text). Null only when the fact is a pure existence record. */
  value: string | null;
  /** How the value reads in prose ("9 November 2026"). */
  display: string;
  /** ISO date the fact was checked/recorded, null when the source recorded none. */
  checkedAt: string | null;
  /** Hash of (ref, value, checkedAt). Changes whenever the underlying fact changes. */
  fingerprint: string;
  /** Official page this fact was recorded from, when it has one. */
  sourceUrl: string | null;
  /** The listing/cycle id the fact belongs to, for opportunity facts and changes. */
  cycleId?: string;
  /** Public path of the page that shows the fact, for linking. */
  path?: string;
}

export type SegmentKind = "claim" | "label";

export interface TextSegment {
  id: string;
  kind: SegmentKind;
  text: string;
  /** Fact refs that support a claim. Always empty for labels. */
  traces: string[];
  /** Tokens the compiler computed from the traced facts (for example a day count) and vouches for. */
  derived?: string[];
}

/** The kinds of structured data block. Only `prose` is not a Providia utility. */
export type BlockType =
  | "opportunity_card" // a verified opportunity: deadline, funding, eligibility, official page
  | "deadline_table" // verified deadlines side by side
  | "change_history" // recorded changes to a verified fact
  | "provenance" // where each fact came from and when it was checked
  | "checklist" // confirmed application requirements
  | "roadmap" // an ordered learning path
  | "skill_map" // a skill, the courses that teach it and the roles that need it
  | "simulation_brief" // a work simulation: scope, time, skills it evidences
  | "inventory_insight" // an original aggregate over Providia's verified inventory
  | "comparison" // useful side-by-side of verified facts
  | "index" // links to other assets (an edition's table of contents); not a utility on its own
  | "prose";

export const UTILITY_BLOCK_TYPES: readonly BlockType[] = [
  "opportunity_card", "deadline_table", "change_history", "provenance", "checklist", "roadmap", "skill_map", "simulation_brief", "inventory_insight", "comparison",
] as const;

export type CellValue = string | number | boolean | null;

export interface BlockRow {
  /** Fact refs this row is made of (at least one). */
  refs: string[];
  cells: Record<string, CellValue>;
  /** Tokens the compiler computed from the row's facts and vouches for (e.g. a count). */
  derived?: string[];
  /** Public path the row links to. */
  path?: string;
}

export interface Block {
  id: string;
  type: BlockType;
  /** A label segment. */
  heading: TextSegment;
  /** Optional claim sentence introducing the block. */
  intro?: TextSegment;
  rows: BlockRow[];
}

export type AssetKind = "edition" | "newsroom_item";

export interface AssetLink {
  path: string;
  anchor: string;
  rel: "related" | "source" | "next_step" | "tool";
}

export interface AssetDraft {
  slug: string;
  kind: AssetKind;
  /** The franchise (format) that compiled it. */
  franchise: string;
  /** The entity the page is about; with topicKey it identifies THE canonical page. */
  entityKey: string;
  topicKey: string;
  /** The edition date this asset belongs to (the edition itself, or the day an item was first compiled). */
  editionDate: string;
  headline: TextSegment;
  summary: TextSegment;
  blocks: Block[];
  facts: FactSnapshot[];
  links: AssetLink[];
  /** Latest checkedAt among its facts: the honest "updated" time. Null when no fact recorded a date. */
  updatedOn: string | null;
}

export interface Violation {
  code:
    | "no_facts"
    | "claim_untraced"
    | "trace_unknown_ref"
    | "trace_unresolved"
    | "claim_token_unsupported"
    | "label_has_factual_token"
    | "row_untraced"
    | "row_token_unsupported"
    | "duplicate_segment_id"
    | "empty_segment"
    | "bad_link"
    | "duplicate_fact_ref";
  where: string;
  detail: string;
}

export interface UtilityVerdict {
  ok: boolean;
  /** Block types that count as a Providia advantage. */
  advantages: BlockType[];
  reasons: string[];
}

export type PlanDecision = "create" | "update" | "skip";

export interface ExistingAsset {
  slug: string;
  entityKey: string | null;
  topicKey: string | null;
  kind: string;
  status: "active" | "retired";
  headline: string;
  latest: { version: number; contentHash: string | null; published: boolean; factRefs: Array<{ ref: string; fingerprint: string }> } | null;
}

export interface AssetPlan {
  decision: PlanDecision;
  reasons: string[];
  /** The existing canonical asset an update targets, or the one a skip points at. */
  targetSlug: string | null;
  /** Fact refs whose fingerprint differs from the published version (updates only). */
  changedRefs: string[];
}
