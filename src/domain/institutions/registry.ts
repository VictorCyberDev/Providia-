/**
 * Institution layer. Architecture first: the model, a lookup and graceful country-level fallback.
 * The registry ships EMPTY on purpose: an institution is added only with a registrar/portal URL somebody has checked
 * (source + checkedAt), prioritised by where real users study. Unknown institutions fall back to country guidance.
 */
export interface InstitutionRecord {
  id: string;
  name: string;
  /** ISO alpha-2. */
  country: string;
  institutionType: "university" | "polytechnic" | "college" | "school" | "other";
  gradingSystems: string[];
  transcriptMethod?: "portal" | "registrar_office" | "third_party" | "email" | "mail";
  registrarUrl?: string;
  portalUrl?: string;
  /** Plain-words guidance specific to this institution. */
  officialDocumentGuidance?: string;
  source: { name: string; url?: string };
  /** ISO date the details were last checked. */
  checkedAt: string;
}

const RECORDS: InstitutionRecord[] = [];

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export function findInstitution(name: string | undefined, country: string | undefined, records: readonly InstitutionRecord[] = RECORDS): InstitutionRecord | null {
  if (!name || !name.trim()) return null;
  const n = norm(name);
  return records.find((r) => (!country || r.country === country.toUpperCase()) && norm(r.name) === n) ?? null;
}
export const institutionCount = () => RECORDS.length;
