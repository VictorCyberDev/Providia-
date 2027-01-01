/**
 * Editorial source holds for collector records with an independently confirmed
 * contradiction. A date alone does not override an explicit provider closure.
 * Review before removing a hold; keep the programme URL useful while it is held.
 */
export const TKA_2027_HOLD = {
  slug: "tka-solid-foundations-2027-nigerian-scholarship",
  title: "TKA 2027 Nigerian College/University Scholarship: Application Status",
  checkedOn: "2026-12-03",
  source: "https://tkasolidfoundations.org/scholarships/2027-nigerian-scholarship",
  description: "The provider currently marks the 2027 application as closed, despite displaying a December 20 date. Check the official page for updates.",
} as const;

export function isTka2027Held(slug: string, officialUrl = ""): boolean {
  if (slug === TKA_2027_HOLD.slug) return true;
  try {
    const url = new URL(officialUrl);
    return url.protocol === "https:" &&
      url.hostname.replace(/^www\./, "") === "tkasolidfoundations.org" &&
      url.pathname.replace(/\/+$/, "") === "/scholarships/2027-nigerian-scholarship";
  } catch {
    return false;
  }
}
