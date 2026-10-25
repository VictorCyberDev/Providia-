import type { Opportunity } from "../../src/data/types";
import { explainProvenance, type CycleProvenance, type ProvenanceInput } from "../../src/domain/sources/provenance";
import { opp, TEST_TODAY } from "../../src/lib/discovery/testing";

/**
 * Fixtures for the provenance UI tests. The source network rows follow the exact shapes loadCycleProvenance builds from the
 * database (src/lib/sources/provenance-server.ts), and are turned into explanations by the real explainer, so the tests exercise
 * the same data the pages see. Text in INTERNAL is what must never appear in public output.
 */
export const TODAY = TEST_TODAY; // 2026-10-20

export const INTERNAL = {
  flagReason: "accepted provider correction #41 awaits evidence review (reviewer note: SECRET-REVIEWER-NOTE)",
  editorial: "editorial_review",
  contact: "corrections@private-contact.example",
  actor: "admin:00000000-0000-0000-0000-00000000dead",
};

export function listing(partial: Partial<Opportunity> = {}): Opportunity {
  return opp({
    id: "delta-futures-engineering-2026",
    slug: "delta-futures-engineering-2026",
    title: "Delta Futures Engineering Scholarship 2026",
    shortTitle: "Delta Futures Engineering",
    provider: "Delta Futures Foundation",
    funding: "full",
    amountText: "Full tuition and a stipend",
    deadline: "2026-12-01",
    deadlineNote: "11:59 pm WAT",
    opens: "2026-09-01",
    eligibility: { countries: ["NG", "GH"], note: "Applicants must hold an admission offer." },
    levels: ["undergraduate"],
    minCgpa: { value: 3.5, scale: 5 },
    officialUrl: "https://deltafutures.example.org/apply",
    lastVerified: "2026-10-17",
    verification: {
      officialSource: { status: "confirmed", checkedAt: "2026-10-17", source: "https://deltafutures.example.org/apply", method: "recheck" },
      applicationPortal: { status: "confirmed", checkedAt: "2026-10-17", source: "https://deltafutures.example.org/apply", method: "recheck" },
      deadline: { status: "confirmed", checkedAt: "2026-10-17", source: "https://deltafutures.example.org/apply", method: "recheck" },
      funding: { status: "unconfirmed", checkedAt: "2026-10-17", source: "https://deltafutures.example.org/apply", method: "collector" },
      eligibility: { status: "changed", checkedAt: "2026-10-10", source: "https://deltafutures.example.org/apply", method: "recheck" },
      provider: { status: "unchecked" },
    },
    ...partial,
  });
}

const iso = (d: string) => `${d}T08:00:00.000Z`;

export function networkInput(over: Partial<ProvenanceInput> = {}): ProvenanceInput {
  return {
    cycleId: "cycle:delta-futures-engineering-2026",
    canonical: { status: "open", deadline: "2026-12-01", application_url: "https://deltafutures.example.org/apply", official_url: "https://deltafutures.example.org/apply" },
    sources: [
      { id: 11, url: "https://deltafutures.example.org/apply", sourceType: "official_owner", tier: 1, isOfficial: true, status: "active", lastCheckedAt: iso("2026-10-19"), lastAvailableAt: iso("2026-10-19"), health: { state: "healthy", consecutiveFailures: 0, staleSince: null, lastKnownGoodAt: iso("2026-10-19"), lastSuccessAt: iso("2026-10-19") } },
    ],
    evidence: [],
    observed: [
      { snapshotId: 501, sourceId: 11, factKey: "deadline", value: "2026-12-01", snippet: "Applications close 1 December 2026", fetchedAt: iso("2026-10-19") },
      { snapshotId: 501, sourceId: 11, factKey: "status", value: "open", snippet: null, fetchedAt: iso("2026-10-19") },
    ],
    changes: [],
    flags: [],
    editorial: { editorialState: INTERNAL.editorial, strictVerified: false, verifiedFactKeys: [] },
    ...over,
  };
}

export const network = (over: Partial<ProvenanceInput> = {}): CycleProvenance => explainProvenance(networkInput(over));
