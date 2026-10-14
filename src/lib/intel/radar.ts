import type { Opportunity } from "@/data/types";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "@/lib/store";
import { daysUntil } from "@/lib/format";
import { assessGaps } from "./gaps";
import { assessMatch } from "./match";
import { nextBestAction } from "./next-action";
import { opportunityFacts, type OpportunityFacts } from "./opportunity";
import type { IntelProfile } from "./profile";
import { assessPriority, comparePriority } from "./priority";
import { assessReadiness } from "./readiness";
import type { Gap, MatchV2, NextAction, PriorityResult, ReadinessResult, WhyResult } from "./types";
import { explainMatch } from "./why";

/**
 * The intelligence slice for one student and one opportunity:
 * eligibility → fit → priority → why → gaps → readiness → next action.
 */
export interface IntelAssets {
  vault: VaultDoc[];
  letters: LetterDraft[];
  cv?: CvDoc;
}

export interface OpportunityIntel {
  o: Opportunity;
  facts: OpportunityFacts;
  daysLeft: number;
  match: MatchV2;
  priority: PriorityResult | null;
  why: WhyResult;
  readiness: ReadinessResult;
  gaps: Gap[];
  next: NextAction | null;
  app: Application | null;
}

export function assessOpportunity(o: Opportunity, profile: IntelProfile, assets: IntelAssets, app: Application | null, today: string): OpportunityIntel {
  const match = assessMatch(o, profile, today);
  const readiness = assessReadiness({ requirements: o.requirements, app, vault: assets.vault, letters: assets.letters, cv: assets.cv });
  return {
    o,
    facts: opportunityFacts(o, today),
    daysLeft: daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)),
    match,
    priority: assessPriority(o, match, today),
    why: explainMatch(match),
    readiness,
    gaps: assessGaps({ o, match, readiness, app, today }),
    next: nextBestAction({ o, match, readiness, app, today }),
    app,
  };
}

export interface RadarInput {
  opportunities: Opportunity[];
  profile: IntelProfile;
  assets: IntelAssets;
  applications: Application[];
  hidden?: string[];
  today: string;
}

/**
 * Signed-in Opportunity Radar. Public M5/M6 search ranking is separate and untouched.
 * Warning, closed and confirmed-ineligible opportunities are excluded. Remaining items use the transparent
 * M7 priority tuple; ties fall back to opportunity id for deterministic output.
 */
export function opportunityRadar({ opportunities, profile, assets, applications, hidden = [], today }: RadarInput): OpportunityIntel[] {
  const now = new Date(`${today}T00:00:00Z`);
  return opportunities
    .filter((o) => o.trust !== "warning" && !hidden.includes(o.id) && daysUntil(o.deadline, now) >= 0)
    .map((o) => assessOpportunity(o, profile, assets, applications.find((a) => a.oppId === o.id) ?? null, today))
    .filter((x): x is OpportunityIntel & { priority: PriorityResult } => x.priority !== null)
    .sort((a, b) => comparePriority(a.priority, b.priority) || a.o.id.localeCompare(b.o.id));
}
