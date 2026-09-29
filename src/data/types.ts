/**
 * Content model — mirrors the canvas (Opportunities, Article, Scam Shield boards).
 *
 * Opportunities are real listings researched from official sources (content/opportunities/*.json,
 * built by scripts/build-opportunities.mjs). Details must come from the official page; anything we
 * couldn't confirm is marked "verify" and never stated as fact.
 */

export type Level = "secondary" | "undergraduate" | "postgraduate";
export type Funding = "full" | "partial" | "stipend" | "travel";
export type Field = "engineering" | "medicine" | "law" | "business" | "science" | "computing" | "arts" | "any";

/** Trust levels (Landing "How Providia keeps you safe"): icon + label, never colour alone. */
export type Trust = "verified" | "unverified" | "warning";

export type ScamSignalId =
  | "asks-payment"
  | "urgent-pressure"
  | "asks-bank-details"
  | "guarantees-win"
  | "no-contact-info"
  | "not-listed-elsewhere";

export interface ScamSignal {
  id: ScamSignalId;
  label: string; // e.g. "Asks for payment"
  explain: string; // plain-language reason
}

export interface Requirement {
  /** Document type key (src/data/doc-types.ts) — maps to Vault items. */
  doc: string;
  label: string; // "One recommendation letter from a lecturer"
  /**
   * "verify" = not confirmed from the official source. UI shows "Check the
   * official page" and never states it as fact (design/requirements-matrix.json → verifyHandling).
   */
  status: "confirmed" | "verify";
  /** For inline minimums, e.g. { cgpa: 3.5, scale: 5 }. */
  min?: { cgpa?: number; scale?: 4 | 5 | 7 | 10; words?: number };
}

export interface Opportunity {
  id: string; // == slug
  slug: string;
  title: string; // card headline: "Delta Futures Engineering Scholarship 2026"
  shortTitle: string; // "Delta Futures Engineering"
  summary: string; // exactly the 2-line card description
  provider: string; // who runs it
  trust: Trust;
  country: string; // ISO alpha-2 of the host, or "XX" for unknown/online
  /** For Local/Africa/Global grouping relative to the viewer. */
  continent: "africa" | "europe" | "americas" | "asia" | "oceania" | "unknown";
  levels: Level[];
  fields: Field[];
  funding: Funding;
  amountText: string; // human copy, e.g. "Full tuition + ₦350,000/yr stipend"
  opens?: string; // ISO date
  deadline: string; // ISO date (demo "today" is 2026-09-24)
  deadlineNote?: string; // "11:59 pm WAT"
  badges: Array<"new" | "updated">;
  minCgpa?: { value: number; scale: 4 | 5 | 7 | 10 };
  /** Eligibility rules used to explain the match score ("Why 94%"). */
  eligibility: { countries: string[] | "any"; note?: string };
  requirements: Requirement[];
  statementPrompt?: { prompt: string; words?: number };
  officialUrl: string; // the official apply/info page
  lastVerified: string; // ISO date
  sponsored?: boolean;
  scamSignals: ScamSignalId[]; // non-empty only when trust === "warning"
  /** Pages the details were checked against (official page first). */
  sources?: string[];
  /** Present when a full editorial article exists. */
  article?: Article;
}

export interface Article {
  headline: string; // H1
  dek: string; // standfirst
  kicker: string; // "Nigeria · Undergraduate"
  editor: string; // placeholder "[Editor name]" until a real person owns it
  editorRole: string; // "Scholarships Editor"
  /** Honest authorship: how the text was produced. */
  authorship: "researched-with-ai-reviewed" | "human" | "automated";
  reviewedOn: string; // ISO date
  readMinutes: number;
  whoFor: string[];
  whatYouGet: string;
  pullQuote?: string;
  howToApply: string[];
  timeline?: Array<{ label: string; value: string }>;
  tips: string;
  insight: { commonMistake: string; typicalTimeline: string };
  extraSections?: Array<{ heading: string; body: string[] }>;
}
