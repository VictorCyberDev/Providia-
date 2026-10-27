import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";

export interface CountryOption {
  code: CountryCode;
  name: string;
  dial: string; // "+234"
  flag: string; // regional-indicator emoji (falls back to letters where unsupported)
}

/** No market is promoted for anonymous phone entry; consumers should use the alphabetical list. */
export const POPULAR: CountryCode[] = [];

const flagOf = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

let cache: CountryOption[] | null = null;

export function allCountries(): CountryOption[] {
  if (cache) return cache;
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    names = null;
  }
  cache = getCountries()
    .map((code) => ({ code, name: names?.of(code) ?? code, dial: `+${getCountryCallingCode(code)}`, flag: flagOf(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cache;
}

export function countryOption(code: string | null | undefined): CountryOption | null {
  if (!code) return null;
  return allCountries().find((c) => c.code === code) ?? null;
}

export function searchCountries(q: string): CountryOption[] {
  const s = q.trim().toLowerCase().replace(/^\+/, "");
  const list = allCountries();
  if (!s) return list;
  return list.filter((c) => c.name.toLowerCase().includes(s) || c.code.toLowerCase() === s || c.dial.slice(1).startsWith(s));
}
