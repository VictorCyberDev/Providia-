import { expect, test } from "@playwright/test";
import { findInstitution, institutionCount, type InstitutionRecord } from "../../src/domain/institutions/registry";
import { transcriptGuidance } from "../../src/domain/transcript/guidance";

const KNOWN: InstitutionRecord = { id: "inst-x", name: "University of Examples", country: "NG", institutionType: "university", gradingSystems: ["cgpa-5"], transcriptMethod: "portal", portalUrl: "https://portal.example.edu", registrarUrl: "https://registry.example.edu", officialDocumentGuidance: "Transcripts are processed within 10 working days.", source: { name: "Registrar page" }, checkedAt: "2026-10-01" };

test.describe("transcript assistant", () => {
  test("known institution: institution guidance and its links", () => {
    const g = transcriptGuidance({ country: "NG", institutionName: "University of Examples", policy: { mode: "official_required" }, institutions: [KNOWN] });
    expect(g.basis).toBe("institution");
    expect(g.steps[0]).toBe("Transcripts are processed within 10 working days.");
    expect(g.steps[1]).toBe("Request it through University of Examples's student portal.");
    expect(g.links.map((l) => l.url)).toEqual(["https://registry.example.edu", "https://portal.example.edu"]);
  });
  test("unknown institution: country guidance, hedged, never invented links", () => {
    const g = transcriptGuidance({ country: "NG", institutionName: "Some Unlisted College", policy: { mode: "official_required" } });
    expect(g.basis).toBe("country");
    expect(g.steps[0]).toMatch(/Registry or Academic Affairs office at Some Unlisted College/);
    expect(g.links).toEqual([]);
    expect(g.caveat).toMatch(/Check your institution's own instructions/);
  });
  test("unknown country: the generic fallback sentence", () => {
    const g = transcriptGuidance({ country: "ZZ", policy: { mode: "unknown" } });
    expect(g.basis).toBe("generic");
    expect(g.steps[0]).toBe("Check your institution's registrar or exams office for an official copy.");
    expect(() => transcriptGuidance({ country: null })).not.toThrow();
  });
  test("official transcript required: does not say a simple upload is enough", () => {
    const g = transcriptGuidance({ country: "US", policy: { mode: "official_required" } });
    expect(g.uploadEnough).toBe(false);
    expect(g.heading).toBe("Get your official transcript");
    expect(g.need).toMatch(/official transcript, issued by your school/);
  });
  test("direct delivery: the institution must send it", () => {
    const g = transcriptGuidance({ country: "GB", policy: { mode: "official_required", directDelivery: true } });
    expect(g).toMatchObject({ uploadEnough: false, institutionMustSend: true });
    expect(g.need).toMatch(/sent to the funder directly by your school/);
    expect(g.steps.join(" ")).toMatch(/send it straight to the funder/);
  });
  test("a copy is accepted: upload is enough", () => {
    const g = transcriptGuidance({ country: "US", policy: { mode: "copy_accepted" } });
    expect(g).toMatchObject({ uploadEnough: true, heading: "Add your transcript" });
  });
  test("unknown policy is stated as unknown, in the exact words, with the official-requirement CTA", () => {
    const g = transcriptGuidance({ country: "DE" });
    expect(g.uploadEnough).toBe("unknown");
    expect(g.unverified).toBe(true);
    expect(g.need).toBe("This application requires an academic transcript, but Providia has not verified the exact delivery method. Check the official application instructions before sending it.");
  });
  test("platform delivery and a cited policy are surfaced", () => {
    const g = transcriptGuidance({ country: "US", policy: { mode: "official_required", platformDelivery: true, source: { name: "Funder FAQ", url: "https://x.org" }, checkedAt: "2026-10-01", confidence: "verified" } });
    expect(g.unverified).toBe(false);
    expect(g.policySource).toEqual({ name: "Funder FAQ", url: "https://x.org", checkedAt: "2026-10-01" });
    expect(g.steps.join(" ")).toMatch(/application platform asks your school/);
  });
  test("translation and credential evaluation are separate, labelled steps", () => {
    const g = transcriptGuidance({ country: "NG", policy: { mode: "copy_accepted", translationRequired: true, credentialEvaluationRequired: true } });
    expect(g.extras.map((e) => e.kind)).toEqual(["translation", "credential_evaluation"]);
    expect(g.extras[1]!.text).toMatch(/separate from your transcript and from converting your grades/);
  });
  test("the institution registry ships empty: nothing unverified is presented as known", () => {
    expect(institutionCount()).toBe(0);
    expect(findInstitution("University of Examples", "NG")).toBeNull();
    expect(findInstitution("university of  EXAMPLES", "ng", [KNOWN])?.id).toBe("inst-x");
    expect(findInstitution("University of Examples", "GH", [KNOWN])).toBeNull();
  });
});
