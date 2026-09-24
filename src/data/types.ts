/**
 * Content model. EVERYTHING in src/data is FICTIONAL sample content for the
 * demo build: organisations, programmes, amounts and people are invented and
 * must never be attached to real organisations.
 */

export type StudyLevel = "secondary" | "undergraduate" | "masters" | "phd" | "any";
export type FundingType = "full" | "partial" | "tuition" | "stipend" | "travel" | "fellowship";

export type ScamSignalId =
  | "upfront-fee"
  | "guaranteed-award"
  | "bank-details-early"
  | "chat-only-contact"
  | "urgency-pressure"
  | "free-email-domain"
  | "no-verifiable-provider"
  | "too-good-amount";

export interface ScamSignal {
  id: ScamSignalId;
  label: string;
  /** Plain-language explanation shown to students. */
  explain: string;
  weight: number; // 0-40, summed into a risk score
}

export interface Requirement {
  /** Key into requirements-matrix.json documentTypes. */
  type: string;
  /** Human detail, e.g. "2 letters, one academic". */
  detail?: string;
  /**
   * "confirmed" = stated in the (sample) source.
   * "verify"    = inferred or ambiguous; UI must show "Verify with provider"
   *               and never present it as fact.
   */
  status: "confirmed" | "verify";
}

export interface EssayPrompt {
  id: string;
  prompt: string;
  wordLimit: number;
}

export interface Opportunity {
  id: string;
  slug: string;
  title: string;
  provider: string; // fictional
  providerKind: "university" | "foundation" | "government" | "company" | "ngo" | "unknown";
  summary: string;
  hostCountry: string; // ISO-3166 alpha-2 or "ONLINE"
  eligibleCountries: string[] | "all";
  levels: StudyLevel[];
  fields: string[]; // e.g. ["STEM", "Any"]
  funding: FundingType;
  amount: { value: number; currency: string; per: "year" | "total" | "month" } | null;
  deadline: string; // ISO date
  opens?: string;
  minGpa4?: number; // on 4.0 scale
  requirements: Requirement[];
  essays: EssayPrompt[];
  tags: string[];
  /** Linked editorial article slug. */
  articleSlug: string;
  /** Scam Shield: when non-empty the listing is a WARNING example, not a recommendation. */
  scamSignals: ScamSignalId[];
  lastChecked: string; // ISO date the (fictional) editors last verified
  sourceNote: string; // e.g. "Sample listing — not a real programme"
  hue: number; // 0-360 used for the card artwork gradient
}

export interface ArticleSection {
  heading: string;
  /** Paragraphs; a string starting with "- " lines becomes a list. */
  body: string[];
}

export interface Article {
  slug: string;
  title: string;
  dek: string;
  opportunityId?: string;
  kind: "opportunity" | "guide" | "warning";
  author: { name: string; role: string }; // fictional editors
  /** Honest authorship: how the text was produced. */
  authorship: "human" | "human-ai-assisted";
  reviewedBy?: string;
  published: string;
  updated: string;
  readMinutes: number;
  sections: ArticleSection[];
  keyFacts?: Array<{ label: string; value: string; verify?: boolean }>;
}
