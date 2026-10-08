import type { Opportunity } from "@/data/types";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "@/lib/store";
import { daysUntil } from "@/lib/format";
import { assessGaps } from "./gaps";
import { assessMatch, matchRank } from "./match";
import { nextBestAction } from "./next-action";
import { opportunityFacts, type OpportunityFacts } from "./opportunity";
import type { IntelProfile } from "./profile";
import { assessReadiness } from "./readiness";
import type { EligibilityState, Gap, MatchV2, NextAction, ReadinessResult, WhyResult } from "./types";
import { explainMatch } from "./why";

/**
 * The intelligence slice for one student and one opportunity:
 * eligibility → match → why → missing (gaps) → readiness → next best action, all from the same inputs.
 * Every number and sentence traces back to the profile, the official listing or the student's own documents.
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
  why: WhyResult;
  readiness: ReadinessResult;
  gaps: Gap[];
  next: NextAction | null;
  app: Application | null;
}

export function assessOpportunity(o: Opportunity, profile: IntelProfile, assets: IntelAssets, app: Application | null, today: string): OpportunityIntel {
  const match = assessMatch(o, profile);
  const readiness = assessReadiness({ requirements: o.requirements, app, vault: assets.vault, letters: assets.letters, cv: assets.cv });
  return {
    o,
    facts: opportunityFacts(o, today),
    daysLeft: daysUntil(o.deadline, new Date(`${today}T00:00:00Z`)),
    match,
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
 * Your Opportunity Radar: open, non-flagged opportunities you could apply for (eligible, likely or not yet known),
 * best match first; at equal scores the more certain eligibility first (eligible, likely, can't tell), then soonest deadline.
 * Not-eligible ones are left out; "can't tell yet" (no score) ones come after scored ones.
 */
const CERTAINTY: Record<EligibilityState, number> = { eligible: 0, likely: 1, "cannot-tell": 2, "not-eligible": 3 };

export function opportunityRadar({ opportunities, profile, assets, applications, hidden = [], today }: RadarInput): OpportunityIntel[] {
  const now = new Date(`${today}T00:00:00Z`);
  return opportunities
    .filter((o) => o.trust !== "warning" && !hidden.includes(o.id) && daysUntil(o.deadline, now) >= 0)
    .map((o) => assessOpportunity(o, profile, assets, applications.find((a) => a.oppId === o.id) ?? null, today))
    .filter((x) => x.match.eligibility.state !== "not-eligible")
    .sort(
      (a, b) =>
        matchRank(b.match) - matchRank(a.match) ||
        CERTAINTY[a.match.eligibility.state] - CERTAINTY[b.match.eligibility.state] ||
        a.daysLeft - b.daysLeft ||
        a.o.id.localeCompare(b.o.id),
    );
}
