/**
 * Zod-free constants for the public correction form. The browser form imports THIS file so that the validation library
 * (about 90 kB gzipped) is not shipped to every /providers/<slug> visitor; the server rules live in ./corrections.
 */
export const CORRECTION_FACTS = ["deadline", "opens_on", "status", "funding", "eligibility", "requirements", "application_url", "official_url", "provider"] as const;
export type CorrectionFact = (typeof CORRECTION_FACTS)[number];

export const CORRECTION_FACT_LABEL: Record<CorrectionFact, string> = {
  deadline: "Deadline",
  opens_on: "Opening date",
  status: "Open or closed",
  funding: "Funding",
  eligibility: "Eligibility",
  requirements: "Application requirements",
  application_url: "Application link",
  official_url: "Official page address",
  provider: "Provider or organiser name",
};

export const LIMITS = { claimedMax: 500, noteMax: 1000, urlMax: 500, perIpPerHour: 5, perProviderPerHour: 20, openDuplicatesScanned: 30 } as const;
