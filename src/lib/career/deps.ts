import type { EvidenceRecord } from "@/domain/career/types";
import { loadEvidence } from "./evidence-server";
import { loadCareerContent, type CareerContent } from "./catalog-server";
import { relatedOpportunities, type OpportunityLinkResult, type RoleLinkInput } from "./opportunity-link";
import { supabaseAdminCareerStore, type AdminCareerStore } from "./store";

/**
 * Everything the Career Intelligence services need from the outside world, as one injectable seam. Production wiring is `careerDeps()`;
 * tests pass in-memory fakes so the rules (and the auth boundaries) are exercised without a database.
 */
export interface CareerDeps {
  /** All valid evidence for one learner. The id must come from an authenticated session or a server-side event. */
  evidence(userId: string): Promise<EvidenceRecord[]>;
  admin: AdminCareerStore;
  content(): CareerContent;
  opportunities(role: RoleLinkInput, today: string): OpportunityLinkResult;
  today(): string;
}

export function careerDeps(): CareerDeps {
  return {
    evidence: loadEvidence,
    admin: supabaseAdminCareerStore(),
    content: loadCareerContent,
    opportunities: (role, today) => relatedOpportunities(role, { today }),
    today: () => new Date().toISOString().slice(0, 10),
  };
}
