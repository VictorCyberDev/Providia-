import { expect, test } from "@playwright/test";
import { normalizeCollectedOpportunity } from "../../src/data/runtime";

const today = new Date().toISOString().slice(0, 10);
const snapshot = {
  slug: "m00-source-trust-2027",
  title: "University Scholarships 2027",
  provider: "University Program",
  officialUrl: "https://university.example.edu/funding",
  sources: ["https://university.example.edu/funding", "https://university.example.edu/eligibility"],
  lastVerified: today,
  deadline: "2027-12-31",
  levels: ["postgraduate"],
  fields: ["engineering"],
  funding: "full",
  amountText: "Full tuition",
  eligibleCountries: ["NG"],
  requirements: [],
};

test.describe("M00 collector provenance truth", () => {
  test("fresh timestamps and two HTTPS URLs do not prove source, funding or eligibility", () => {
    const listing = normalizeCollectedOpportunity(snapshot);
    expect(listing).not.toBeNull();
    expect(listing!.trust).toBe("unverified");
    for (const field of ["officialSource", "deadline", "funding", "eligibility", "provider"] as const) {
      expect(listing!.verification?.[field].status).toBe("unconfirmed");
    }
  });

  test("a recorded editorial source confirmation is retained, but an old check is not considered current", () => {
    const recent = normalizeCollectedOpportunity({
      ...snapshot,
      verification: { officialSource: { status: "confirmed", source: snapshot.officialUrl, checkedAt: today, method: "editorial", evidence: "Recorded editorial inspection" } },
    })!;
    expect(recent.trust).toBe("verified");
    expect(recent.verification?.officialSource.status).toBe("confirmed");

    const stale = normalizeCollectedOpportunity({
      ...snapshot,
      lastVerified: "2026-01-01",
      verification: { officialSource: { status: "confirmed", source: snapshot.officialUrl, checkedAt: "2026-01-01", method: "editorial" } },
    })!;
    expect(stale.trust).toBe("unverified");
  });

  test("2026 NNPC-SNEPCo listings cannot advertise the provider's ended 2025 campaign", () => {
    const old = normalizeCollectedOpportunity({
      ...snapshot,
      title: "2026 NNPC - SNEPCo National University Scholarship",
      officialUrl: "https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25",
      sources: [
        "https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25",
        "https://candidate.scholastica.ng/home/activescholarships",
      ],
    });
    expect(old).toBeNull();
    const current = normalizeCollectedOpportunity({
      ...snapshot,
      title: "2026 NNPC - SNEPCo National University Scholarship",
      officialUrl: "https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo26",
      sources: [
        "https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo26",
        "https://candidate.scholastica.ng/home/activescholarships",
      ],
    });
    expect(current).not.toBeNull();
    expect(current?.trust).toBe("unverified");
  });

  test("the evidenced 100x 2026/27 false deadline is withheld until source review", () => {
    const old = normalizeCollectedOpportunity({
      ...snapshot,
      slug: "100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle",
      title: "100x Impact funding for 2026/27 ventures",
      officialUrl: "https://www.100ximpact.org/how-to-apply",
      sources: ["https://www.100ximpact.org/how-to-apply", "https://www.100ximpact.org/what-we-offer"],
      deadline: "2026-11-30",
    });
    expect(old).toBeNull();
  });

  test("a fresh record date cannot launder an old source confirmation into verified status", () => {
    const oldSource = normalizeCollectedOpportunity({
      ...snapshot,
      lastVerified: today,
      verification: { officialSource: { status: "confirmed", checkedAt: "2026-01-01", source: snapshot.officialUrl, method: "editorial" } },
    });
    expect(oldSource?.trust).toBe("unverified");
  });

  test("an editorially quarantined collector record is excluded even if passed directly to the normalizer", () => {
    expect(normalizeCollectedOpportunity({ ...snapshot, status: "quarantined" })).toBeNull();
  });

  test("expired records and non-HTTPS application URLs never enter the runtime catalogue", () => {
    expect(normalizeCollectedOpportunity({ ...snapshot, deadline: "2026-01-01" })).toBeNull();
    expect(normalizeCollectedOpportunity({ ...snapshot, officialUrl: "http://university.example.edu/funding" })).toBeNull();
  });
});
