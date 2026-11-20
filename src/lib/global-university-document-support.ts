import { GLOBAL_INSTITUTIONS, type GlobalInstitution } from "@/data/institutions-global";

/**
 * Document-support directory, NOT a library of university-issued stationery.
 * Institution/ROR verification does not grant permission to reproduce letterhead, logos,
 * seals, stamps, signatures, office addresses, or official forms.
 */
export type UniversityDocumentSupport = GlobalInstitution & {
  draftSupported: true;
  officialStationeryAuthorized: false;
  permissionStatus: "not-documented";
  issuance: "referee-or-university-only";
};

export const GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT: UniversityDocumentSupport[] =
  GLOBAL_INSTITUTIONS.map((institution) => ({
    ...institution,
    draftSupported: true,
    officialStationeryAuthorized: false,
    permissionStatus: "not-documented",
    issuance: "referee-or-university-only",
  }));

export const SUPPORTED_COUNTRIES = [
  { code: "AU", name: "Australia" },
  { code: "CA", name: "Canada" },
  { code: "CN", name: "China" },
  { code: "DE", name: "Germany" },
  { code: "GB", name: "United Kingdom" },
  { code: "GH", name: "Ghana" },
  { code: "IN", name: "India" },
  { code: "PK", name: "Pakistan" },
  { code: "US", name: "United States" },
  { code: "ZA", name: "South Africa" },
] as const;

export function universityDraftToolPath(institution: GlobalInstitution): string {
  return `/tools/scholarship-recommendation-letter?school=${encodeURIComponent(institution.institution)}`;
}

export function assertGlobalUniversitySupportIntegrity() {
  if (GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT.length !== 350) {
    throw new Error("Expected exactly 350 global university entries");
  }
  const unique = new Set(GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT.map((x) => `${x.country}/${x.institution.toLowerCase()}`));
  if (unique.size !== 350) throw new Error("Duplicate university identity in document support catalogue");
  const counts = new Map<string, number>();
  for (const entry of GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT) {
    if (!entry.website || !entry.institution) throw new Error("Incomplete university identity record");
    if (entry.officialStationeryAuthorized !== false || entry.permissionStatus !== "not-documented") {
      throw new Error("Official stationery cannot be inferred from a public directory record");
    }
    counts.set(entry.country, (counts.get(entry.country) ?? 0) + 1);
  }
  for (const country of SUPPORTED_COUNTRIES) {
    if (counts.get(country.code) !== 35) throw new Error("Expected 35 schools for " + country.name);
  }
  return { total: 350, countries: 10, draftSupported: 350, authorizedStationery: 0 };
}
