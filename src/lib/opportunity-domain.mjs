const KINDS = new Set([
  "scholarship",
  "bursary",
  "fellowship",
  "grant",
  "award",
  "competition",
  "internship",
  "graduate_programme",
  "traineeship",
  "apprenticeship",
  "job",
  "accelerator",
  "research_opportunity",
  "exchange",
  "training",
  "conference",
  "other",
]);

export const OPPORTUNITY_DOMAIN_KINDS = Object.freeze([...KINDS]);

export function domainSlug(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function explicitDomain(record) {
  return record?.domain && typeof record.domain === "object" ? record.domain : {};
}

function officialHostSlug(record) {
  try {
    const host = new URL(String(record?.officialUrl ?? "")).hostname.replace(/^www\./i, "");
    return domainSlug(host);
  } catch {
    return "";
  }
}

export function cycleKeyOf(record) {
  const explicit = explicitDomain(record).cycleKey;
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim().toLowerCase();

  // Keep this derivation equivalent in intent to private.opportunity_cycle_key().
  // The current public slug comes first, so ordinary year matches prefer the compatibility identity;
  // a more specific year range is preferred when one is present. Ambiguous cases use an explicit override.
  const haystack = `${record?.slug ?? ""} ${record?.title ?? ""}`
    .replace(/[–—/]/g, "-")
    .toLowerCase();
  const range = haystack.match(/\b(20\d{2})-(20\d{2}|\d{2})\b/);
  if (range) {
    const [, start, rawEnd] = range;
    const end = rawEnd.length === 2 ? `${start.slice(0, 2)}${rawEnd}` : rawEnd;
    return `${start}-${end}`;
  }
  const year = haystack.match(/\b(20\d{2})\b/);
  if (year) return year[1];

  const legacySlug = domainSlug(record?.slug || record?.title || "opportunity");
  return `one-off:${legacySlug}`;
}

export function programmeSlugOf(record) {
  const explicit = explicitDomain(record).programmeSlug;
  if (typeof explicit === "string" && domainSlug(explicit)) return domainSlug(explicit);

  const legacy = domainSlug(record?.slug || record?.title || "opportunity");
  const stripped = legacy
    .replace(/-(?:class|cohort|intake)-of-20\d{2}$/, "")
    .replace(/-(?:class|cohort|intake)-20\d{2}$/, "")
    .replace(/-20\d{2}-(?:20)?\d{2}$/, "")
    .replace(/-20\d{2}$/, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return stripped || legacy;
}

export function opportunityDomainKind(record) {
  const explicit = explicitDomain(record).kind;
  if (typeof explicit === "string" && KINDS.has(explicit)) return explicit;

  const sourceType = String(record?.type ?? "").toLowerCase();
  const aliases = {
    scholarship: "scholarship",
    bursary: "bursary",
    fellowship: "fellowship",
    grant: "grant",
    award: "award",
    competition: "competition",
    internship: "internship",
    graduate_program: "graduate_programme",
    "graduate-programme": "graduate_programme",
    graduate_programme: "graduate_programme",
    traineeship: "traineeship",
    apprenticeship: "apprenticeship",
    job: "job",
    research_placement: "research_opportunity",
    accelerator: "accelerator",
    research: "research_opportunity",
    research_opportunity: "research_opportunity",
    exchange: "exchange",
    training: "training",
    conference: "conference",
    other: "other",
  };
  if (aliases[sourceType]) return aliases[sourceType];

  const text = `${record?.title ?? ""} ${record?.shortTitle ?? ""}`.toLowerCase();
  if (/\bbursar(y|ies)\b/.test(text)) return "bursary";
  if (/\bfellow(ship)?s?\b/.test(text)) return "fellowship";
  if (/\bintern(ship)?s?\b/.test(text)) return "internship";
  if (/\bapprentice(ship)?s?\b/.test(text)) return "apprenticeship";
  if (/\btrainee(ship)?s?\b/.test(text)) return "traineeship";
  if (/\baccelerator\b/.test(text)) return "accelerator";
  if (/\b(exchange|mobility)\b/.test(text)) return "exchange";
  if (/\bconference\b/.test(text)) return "conference";
  if (/\b(training|bootcamp|academy)\b/.test(text)) return "training";
  if (/\b(prize|competition|challenge|contest|hackathon|olympiad)\b/.test(text)) return "competition";
  if (/\bgrants?\b/.test(text)) return "grant";
  if (/\bawards?\b/.test(text) && !/scholar/.test(text)) return "award";
  if (/\b(scholarships?|scholars programme|scholars program|studentships?|tuition waiver|financial aid)\b/.test(text)) return "scholarship";
  if (/\bgraduate (programme|program)\b/.test(text)) return "graduate_programme";
  if (/\bresearch\b/.test(text)) return "research_opportunity";
  return "other";
}

export function deriveOpportunityDomain(record) {
  const legacySlug = domainSlug(record?.slug || record?.id || record?.title);
  if (!legacySlug) throw new Error("opportunity domain identity requires a slug/title");

  const overrides = explicitDomain(record);
  const providerName = String(record?.provider ?? "").trim() || "Unknown provider";
  const providerSlug = domainSlug(overrides.providerSlug || providerName) || officialHostSlug(record) || "unknown-provider";
  const programmeSlug = programmeSlugOf({ ...record, domain: { ...overrides, programmeSlug: overrides.programmeSlug } });
  const cycleKey = cycleKeyOf(record);
  const kind = opportunityDomainKind(record);

  return {
    providerId: typeof overrides.providerId === "string" && overrides.providerId.trim() ? overrides.providerId.trim() : `provider:${providerSlug}`,
    providerSlug,
    programmeId:
      typeof overrides.programmeId === "string" && overrides.programmeId.trim()
        ? overrides.programmeId.trim()
        : `programme:${providerSlug}:${programmeSlug}`,
    programmeSlug,
    cycleId: typeof overrides.cycleId === "string" && overrides.cycleId.trim() ? overrides.cycleId.trim() : `cycle:${legacySlug}`,
    cycleKey,
    kind,
    legacySlug,
  };
}
