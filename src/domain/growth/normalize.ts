/**
 * Deterministic normalisation of demand. The same underlying demand ("Chevening deadlines", "deadline for the chevening!")
 * must always collapse to one dedupe key. Pure functions, no I/O, no randomness, no model calls.
 */

export type LifecycleStage = "discover" | "evaluate" | "prepare" | "apply" | "decide" | "arrive" | "grow" | "unknown";

const STOPWORDS = new Set([
  "a", "an", "the", "for", "to", "in", "of", "and", "or", "on", "at", "by", "with", "from", "how", "do", "does", "can", "i", "my", "me", "we",
  "what", "when", "where", "which", "is", "are", "be", "get", "need", "want", "about", "please", "best", "free",
]);

/** Country / destination aliases to a canonical slug. Multi-word keys are matched before single words. */
const GEOGRAPHY: Record<string, string> = {
  uk: "united-kingdom", "u k": "united-kingdom", britain: "united-kingdom", "great britain": "united-kingdom", england: "united-kingdom",
  "united kingdom": "united-kingdom",
  us: "united-states", usa: "united-states", america: "united-states", "united states": "united-states", "u s": "united-states",
  canada: "canada", germany: "germany", deutschland: "germany", france: "france", netherlands: "netherlands", holland: "netherlands",
  australia: "australia", ireland: "ireland", sweden: "sweden", norway: "norway", finland: "finland", denmark: "denmark", italy: "italy",
  spain: "spain", japan: "japan", china: "china", korea: "south-korea", "south korea": "south-korea", turkey: "turkey", turkiye: "turkey",
  nigeria: "nigeria", ghana: "ghana", kenya: "kenya", uganda: "uganda", tanzania: "tanzania", rwanda: "rwanda", "south africa": "south-africa",
  ethiopia: "ethiopia", egypt: "egypt", morocco: "morocco", cameroon: "cameroon", senegal: "senegal", zambia: "zambia", zimbabwe: "zimbabwe",
  india: "india", pakistan: "pakistan", bangladesh: "bangladesh", "new zealand": "new-zealand", switzerland: "switzerland", belgium: "belgium",
  austria: "austria", poland: "poland", hungary: "hungary", "saudi arabia": "saudi-arabia", uae: "united-arab-emirates",
  "united arab emirates": "united-arab-emirates", singapore: "singapore", malaysia: "malaysia",
};

/** Ordered: the first matching stage wins. */
const STAGE_RULES: Array<[LifecycleStage, RegExp]> = [
  ["arrive", /\b(visa|arriv\w*|accommodation|housing|airport|pre departure|orientation)\b/],
  ["decide", /\b(result|decision|offer|accepted|acceptance|reject\w*|waitlist)\b/],
  ["apply", /\b(deadline|apply|applic\w*|submit\w*|portal|referee|reference letter|recommendation)\b/],
  ["prepare", /\b(essay|statement|cv|resume|interview|ielts|toefl|gre|gmat|sop|personal statement|document\w*|transcript|prepare|preparation)\b/],
  ["evaluate", /\b(eligib\w*|requirement\w*|qualif\w*|criteria|age limit|gpa|fit|chance\w*|cost|fund\w*|stipend)\b/],
  ["grow", /\b(career|skill\w*|course\w*|learn\w*|job\w*|intern\w*|salary|upskill)\b/],
  ["discover", /\b(scholarship\w*|fellowship\w*|grant\w*|bursar\w*|opportunit\w*|list|open|new|find|search)\b/],
];

function fold(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Words whose trailing s is part of the name, not a plural. */
const KEEP = new Set(["ielts", "gres", "chess", "politics", "physics", "mathematics", "economics", "ethics", "stats"]);

function stem(token: string): string {
  if (KEEP.has(token)) return token;
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("us")) return token.slice(0, -1);
  return token;
}

export interface NormalisedTerm {
  /** Canonical, order-independent token string used for dedupe. */
  key: string;
  tokens: string[];
  /** Canonical geography slug found in the text, or null. */
  geography: string | null;
  stage: LifecycleStage;
}

/** Lowercase, strip accents/punctuation/stopwords, light stemming, extract geography, sort tokens. */
export function normaliseTerm(raw: string): NormalisedTerm {
  const folded = fold(String(raw ?? ""));
  const words = folded.split(" ").filter(Boolean);
  let geography: string | null = null;
  const rest: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const two = words.slice(i, i + 2).join(" ");
    const three = words.slice(i, i + 3).join(" ");
    if (words.length >= i + 3 && GEOGRAPHY[three]) {
      geography ??= GEOGRAPHY[three]!;
      i += 2;
    } else if (words.length >= i + 2 && GEOGRAPHY[two]) {
      geography ??= GEOGRAPHY[two]!;
      i += 1;
    } else if (GEOGRAPHY[words[i]!]) {
      geography ??= GEOGRAPHY[words[i]!]!;
    } else if (!STOPWORDS.has(words[i]!)) {
      rest.push(stem(words[i]!));
    }
  }
  const tokens = [...new Set(rest)].sort();
  return { key: tokens.join(" "), tokens, geography, stage: inferStage(folded) };
}

export function inferStage(folded: string): LifecycleStage {
  const text = fold(folded);
  for (const [stage, re] of STAGE_RULES) if (re.test(text)) return stage;
  return "unknown";
}

export function slug(raw: string): string {
  return fold(raw).replace(/ /g, "-").slice(0, 80);
}

export interface DemandObjectInput {
  /** The raw question or topic, e.g. a search term. */
  text: string;
  /** Geography the demand was observed in (ISO-ish country slug or code); the text's own geography wins for the object's subject. */
  observedCountry?: string | null;
  audience?: string | null;
  relatedEntity?: { type: "opportunity" | "provider" | "programme" | "skill" | "course" | "country" | "field"; id: string } | null;
  stage?: LifecycleStage | null;
}

export interface NormalisedDemandObject {
  dedupe_key: string;
  intent: string;
  audience: string;
  geography: string;
  lifecycle_stage: LifecycleStage;
  related_entity_type: string;
  related_entity_id: string | null;
  market: { country?: string; destination?: string; audience?: string };
}

/**
 * Normalise to a demand object. The dedupe key is intent|audience|geography|stage|entity, so identical demand dedupes and
 * anything that differs in a real dimension stays separate. Unknown dimensions stay "unknown" (never guessed).
 */
export function normaliseDemandObject(input: DemandObjectInput): NormalisedDemandObject | null {
  const t = normaliseTerm(input.text);
  if (!t.key) return null;
  const geography = t.geography ?? "unknown";
  const audience = input.audience ? slug(input.audience) || "unknown" : "unknown";
  const stage = input.stage ?? t.stage;
  const entityType = input.relatedEntity?.type ?? "none";
  const entityId = input.relatedEntity ? slug(input.relatedEntity.id) : null;
  const observedCountry = input.observedCountry ? slug(input.observedCountry) : "";
  return {
    dedupe_key: [t.key, audience, geography, stage, entityType === "none" ? "-" : `${entityType}:${entityId}`].join("|"),
    intent: t.key,
    audience,
    geography,
    lifecycle_stage: stage,
    related_entity_type: entityType,
    related_entity_id: entityId,
    market: {
      ...(observedCountry ? { country: observedCountry } : {}),
      ...(t.geography ? { destination: t.geography } : {}),
      ...(audience !== "unknown" ? { audience } : {}),
    },
  };
}
