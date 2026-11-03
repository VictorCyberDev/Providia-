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

/** Academic GPA scales currently represented by verified opportunity sources. */
export type GpaScale = 3 | 4 | 5 | 7 | 10;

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
  min?: { cgpa?: number; scale?: GpaScale; words?: number };
}

/** What kind of opportunity it is. "other" when the official title/page doesn't say. */
export type OpportunityType = "scholarship" | "fellowship" | "internship" | "competition" | "research" | "graduate_program" | "grant" | "apprenticeship" | "traineeship" | "accelerator" | "job" | "other";

/**
 * Permanent domain identity beneath the legacy/public listing slug.
 *
 * M2 deliberately keeps this separate from `id`/`slug`: existing public URLs stay stable until the
 * controlled M5 URL migration. `programmeId` groups recurring cycles while `cycleId` identifies the
 * exact current/historical cycle. The richer `kind` is domain taxonomy and does not replace the
 * compatibility `type` field used by the current UI.
 */
export interface OpportunityDomainIdentity {
  providerId: string;
  providerSlug: string;
  programmeId: string;
  programmeSlug: string;
  cycleId: string;
  cycleKey: string;
  kind:
    | "scholarship"
    | "bursary"
    | "fellowship"
    | "grant"
    | "award"
    | "competition"
    | "internship"
    | "graduate_programme"
    | "traineeship"
    | "apprenticeship"
    | "job"
    | "accelerator"
    | "research_opportunity"
    | "exchange"
    | "training"
    | "conference"
    | "other";
  /** Current public slug retained as a compatibility alias, not the future programme canonical. */
  legacySlug: string;
}

/** Per-field verification (src/lib/intel/verification.ts reads it). Never set to "confirmed" without evidence. */
export type CheckStatus = "confirmed" | "changed" | "unconfirmed" | "unchecked";
export interface FieldCheck {
  status: CheckStatus;
  /** ISO date of the check. */
  checkedAt?: string;
  /** The page the check was made against. */
  source?: string;
  /** editorial = reviewed by a person; collector = extracted from the official page; recheck = the daily re-check. */
  method?: "editorial" | "collector" | "recheck";
  /** Plain-language evidence shown to students. */
  evidence?: string;
}
export type VerifiedField = "officialSource" | "applicationPortal" | "deadline" | "funding" | "eligibility" | "provider";
export type Verification = Record<VerifiedField, FieldCheck>;

export interface Opportunity {
  id: string; // == slug (legacy compatibility identity until M5)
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
  minCgpa?: { value: number; scale: GpaScale };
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
  /** Kind of opportunity, and whether it came from the official source or was read from the official title. */
  type?: OpportunityType;
  typeSource?: "official" | "title";
  /** Per-field verification trail (built by scripts/build-opportunities.mjs, updated by the daily re-check). */
  verification?: Verification;
  /** M2 permanent Provider → Programme → Cycle identity. Existing UI can ignore it safely. */
  domain?: OpportunityDomainIdentity;
  /**
   * M16 career block: skill and hard requirements stated by the official source, each KNOWN or UNKNOWN. Raw, untrusted
   * until parsed by src/domain/launch/requirements.ts (parseCareerBlock); an invalid block is treated as absent.
   */
  career?: unknown;
  /**
   * Optional, additive (Context Engine). How the funder wants the academic transcript: absent = unknown, shown as "Check the official page".
   * Set from the official source only; never inferred.
   */
  /** Optional structured closing time (otherwise only an unambiguous "HH:MM ZONE" note is read). */
  deadlineAt?: { time: string; timeZone: string; zoneLabel?: string };
  transcriptPolicy?: { mode: "official_required" | "copy_accepted" | "unknown"; directDelivery?: boolean; translationRequired?: boolean; credentialEvaluationRequired?: boolean };
  /**
   * Optional, additive (visual identity). Every image field needs provenance: no source/licence = the image is not shown and a
   * Providia fallback is used. Never scrape or hotlink arbitrary images; never imply a partnership.
   */
  visual?: OpportunityVisual;
}

export interface OpportunityVisual {
  providerLogoUrl?: string;
  providerLogoSource?: string;
  heroImageUrl?: string;
  heroImageSource?: string;
  heroImageLicense?: string;
  institutionName?: string;
  institutionLogoUrl?: string;
  destinationCity?: string;
  destinationCountry?: string;
  visualTheme?: "warm" | "cool" | "forest" | "dusk" | "sand";
  imageVerifiedAt?: string;
}

/**
 * The fields a listing card (and the match and eligibility logic behind its fit label) reads, and nothing else.
 * List pages pass this to client components instead of the whole Opportunity, so the page does not serialise
 * requirements, sources, articles or evidence text for every card. A full Opportunity is assignable to it.
 */
export type CardOpportunity = Pick<
  Opportunity,
  "id" | "slug" | "title" | "summary" | "trust" | "country" | "continent" | "levels" | "fields" | "funding" | "opens" | "deadline" | "badges" | "minCgpa" | "eligibility" | "lastVerified" | "type" | "sponsored" | "verification"
> & { domain?: Pick<OpportunityDomainIdentity, "programmeSlug"> };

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
