/**
 * Visual identity for an opportunity. An image is shown ONLY when it has provenance: a source, a licence and a
 * verification date, on an https URL. Otherwise a Providia editorial fallback is used. We never scrape or hotlink arbitrary
 * images and never imply a partnership. Pure so the rules are tested.
 */
export interface VisualInput {
  title: string;
  provider: string;
  country: string;
  fields: string[];
  funding: "full" | "partial" | "stipend" | "travel";
  visual?: {
    providerLogoUrl?: string;
    providerLogoSource?: string;
    heroImageUrl?: string;
    heroImageSource?: string;
    heroImageLicense?: string;
    institutionName?: string;
    institutionLogoUrl?: string;
    destinationCountry?: string;
    visualTheme?: Theme;
    imageVerifiedAt?: string;
  };
}

export type Theme = "warm" | "cool" | "forest" | "dusk" | "sand";

export interface VisualIdentity {
  kind: "image" | "logo" | "fallback";
  imageUrl?: string;
  logoUrl?: string;
  /** Attribution to print under an image. */
  credit?: string;
  theme: Theme;
  initials: string;
  /** e.g. "Fully funded". */
  fundingLabel: string;
  /** Provider name, or the institution when one is stated. */
  byline: string;
}

const isHttps = (u: string | undefined): u is string => {
  if (!u) return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

const THEME_BY_FIELD: Record<string, Theme> = { engineering: "cool", computing: "cool", science: "forest", medicine: "forest", law: "dusk", business: "sand", arts: "warm" };
const FUNDING_LABEL = { full: "Fully funded", partial: "Partly funded", stipend: "Stipend", travel: "Travel support" } as const;

export function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(the|of|and|for|in)$/i.test(w));
  return (words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "P").slice(0, 2);
}

export function visualIdentityFor(o: VisualInput): VisualIdentity {
  const v = o.visual ?? {};
  const field = o.fields.find((f) => f !== "any") ?? "";
  const theme: Theme = v.visualTheme ?? THEME_BY_FIELD[field] ?? "warm";
  const byline = v.institutionName?.trim() || o.provider;
  const base = { theme, initials: initialsOf(o.provider || o.title), fundingLabel: FUNDING_LABEL[o.funding], byline };
  // 1-2: official artwork / imagery, only with full provenance.
  if (isHttps(v.heroImageUrl) && v.heroImageSource?.trim() && v.heroImageLicense?.trim() && v.imageVerifiedAt) {
    return { kind: "image", imageUrl: v.heroImageUrl, credit: `${v.heroImageSource} · ${v.heroImageLicense}`, ...base };
  }
  // 3: an official logo (institution before provider), with a stated source.
  if (isHttps(v.institutionLogoUrl) && v.imageVerifiedAt) return { kind: "logo", logoUrl: v.institutionLogoUrl, ...base };
  if (isHttps(v.providerLogoUrl) && v.providerLogoSource?.trim() && v.imageVerifiedAt) return { kind: "logo", logoUrl: v.providerLogoUrl, ...base };
  // 5: Providia editorial fallback.
  return { kind: "fallback", ...base };
}
