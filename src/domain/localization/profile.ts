import type { Profile } from "@/lib/store";

/**
 * Localization fields layered onto the legacy browser profile without changing the production database.
 * `country` remains a compatibility field only; it must never be treated as citizenship/residence.
 */
export interface LocalizationProfileFields {
  studyCountry?: string;
  citizenships?: string[];
  legalResidences?: string[];
  educationSystemId?: string;
  qualificationId?: string;
  interfaceLocale?: string;
  displayCurrency?: string;
  fundingPreference?: "any" | "partial" | "full";
}

export type LocalizedProfile = Profile & LocalizationProfileFields;

export function localizedProfile(profile: Profile): LocalizedProfile {
  return profile as LocalizedProfile;
}

/** Explicit study context only. Legacy country is accepted only when the user set it manually. */
export function studyCountryOf(profile: Profile): string | undefined {
  const p = localizedProfile(profile);
  if (p.studyCountry) return p.studyCountry;
  return profile.country && profile.countrySource === "manual" ? profile.country : undefined;
}

/**
 * Applicant-country facts are intentionally independent from study country.
 * A manually supplied study country must never become citizenship or residence by implication.
 */
export function applicantCountriesOf(profile: Profile): string[] {
  const p = localizedProfile(profile);
  return [...new Set([...(p.citizenships ?? []), ...(p.legalResidences ?? [])].filter(Boolean))];
}
