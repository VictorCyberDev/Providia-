import type { EducationLevel } from "../context/types";
import { academicSystemFor, expectedExams } from "../academic/registry";
import type { RequirementDefinition } from "./types";

/**
 * Layered rules beneath the opportunity's own list. These ADD context the funder did not spell out (never override it;
 * precedence in resolver.ts drops any rule whose requirement type the opportunity already states).
 * Everything here is certainty "likely" or "conditional", never "confirmed": only an official source confirms.
 */
const GEN = { checkedAt: "2026-09-24", name: "Providia requirements matrix" };

const def = (d: Omit<RequirementDefinition, "scope"> & { scope?: RequirementDefinition["scope"] }): RequirementDefinition => ({ scope: "scholarship", ...d });

/** Education-country layer: the national qualification a student of this system usually has to show. */
export function educationCountryRules(country: string | null | undefined, level: EducationLevel | "" | undefined): RequirementDefinition[] {
  const sys = academicSystemFor(country, level);
  if (sys.coverage === "generic") return [];
  const out: RequirementDefinition[] = [];
  const exams = expectedExams(sys.level);
  if (exams.length && level !== "postgraduate") {
    out.push(def({
      id: "rule:national_exam", type: "national_exam", label: `${exams.join(" / ")} result`, certainty: "likely", required: true,
      reason: `Applicants who studied in ${sys.name} are usually asked for their national exam results.`, layer: "education_country", source: GEN, doc: sys.level.documents[0],
    }));
  }
  return out;
}

/** Destination layer: what the destination commonly adds. Visa-stage items are scoped "visa" and kept out of the scholarship list. */
export function destinationRules(host: string | null | undefined): RequirementDefinition[] {
  const h = (host || "").toUpperCase();
  const out: RequirementDefinition[] = [];
  if (["GB", "US", "CA", "AU"].includes(h)) {
    out.push(def({ id: "rule:english", type: "english_language", label: "English language evidence", certainty: "conditional", required: true, reason: "Studying in this country usually needs English evidence unless you are exempt. Check the official page for exemptions.", layer: "destination", source: GEN, doc: "english-test" }));
  }
  if (h === "DE") {
    out.push(def({ id: "rule:credential-eval", type: "credential_evaluation", label: "Credential check (APS)", certainty: "conditional", required: true, reason: "Applicants from some countries need their credentials checked before applying. Check the official page.", layer: "destination", source: GEN, dependencies: ["req:transcript"] }));
  }
  if (["CA", "AU", "DE", "GB", "US"].includes(h)) {
    out.push(def({ id: "rule:funds", type: "proof_of_funds", label: "Proof of funds", certainty: "conditional", required: true, reason: "This is normally a visa requirement, not part of the scholarship application.", layer: "destination", scope: "visa", source: GEN, doc: "proof-of-funds" }));
  }
  if (h === "CN") {
    out.push(def({ id: "rule:translation", type: "translation", label: "Certified translation of your documents", certainty: "likely", required: true, reason: "Documents not in Chinese or English usually need a certified translation. Check the official page.", layer: "destination", source: GEN, dependencies: ["req:transcript"] }));
  }
  return out;
}

/** Regional/generic layer: a safe baseline when nothing else is known. */
export function genericRules(level: EducationLevel | "" | undefined): RequirementDefinition[] {
  if (level !== "postgraduate" && level !== "undergraduate") return [];
  return [def({ id: "rule:transcript", type: "academic_transcript", label: "Academic transcript", certainty: "likely", required: true, reason: "Most applications ask for your academic record.", layer: "generic", source: GEN, doc: "transcript" })];
}
