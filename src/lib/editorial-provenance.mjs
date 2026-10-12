import { createHash } from "node:crypto";

/**
 * @typedef {Object} EvidenceRow
 * @property {string|number} [id]
 * @property {string|number|null} [correctionOfId]
 * @property {string|number|null} [correction_of_id]
 * @property {string} [factKey]
 * @property {string} [evidenceStatus]
 * @property {string} [reviewState]
 * @property {number|string} [sourceTier]
 * @property {string|null} [verifiedAt]
 */

export const SOURCE_TYPES = Object.freeze({
  official_owner: 1,
  official_application: 1,
  official_announcement: 2,
  reputable_secondary: 3,
  community_discovery: 4,
});

export const EDITORIAL_STATES = Object.freeze([
  "discovered", "source_captured", "structured", "editorial_review", "verified", "published", "monitored",
  "reverify_required", "closed", "archived", "withdrawn", "invalid", "scam", "source_unavailable",
]);

export const CONSEQUENTIAL_FACTS = Object.freeze([
  "status", "opens_on", "deadline", "funding", "eligibility", "requirements", "language_requirements",
  "application_url", "official_url",
]);

const TRACKING_PARAMS = /^(utm_.+|gclid|fbclid|mc_cid|mc_eid)$/i;
const MATERIAL_FACTS = new Set(CONSEQUENTIAL_FACTS);
const CRITICAL_STATUS = new Set(["withdrawn", "suspended", "invalid", "scam"]);

export function sourceTier(sourceType) {
  return SOURCE_TYPES[sourceType] ?? null;
}

export function normalizeSourceUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.pathname = url.pathname.replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
    for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    const entries = [...url.searchParams.entries()].sort(([ak, av], [bk, bv]) =>
      ak === bk ? av.localeCompare(bv) : ak.localeCompare(bk),
    );
    url.search = "";
    for (const [key, val] of entries) url.searchParams.append(key, val);
    return url.toString();
  } catch {
    return String(value).trim();
  }
}

export function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

export function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

export function evidenceHash(value) {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export function classifyChange(factKey, before, after) {
  if (stableJson(before) === stableJson(after)) return "none";
  if (factKey === "status" && CRITICAL_STATUS.has(String(after).toLowerCase())) return "critical";
  if (MATERIAL_FACTS.has(factKey)) return "material";
  return "minor";
}

export function diffConsequentialFacts(before = {}, after = {}) {
  const changes = [];
  for (const factKey of CONSEQUENTIAL_FACTS) {
    const oldValue = before[factKey];
    const newValue = after[factKey];
    const materiality = classifyChange(factKey, oldValue, newValue);
    if (materiality !== "none") changes.push({ factKey, oldValue, newValue, materiality });
  }
  return changes;
}

/**
 * Return append-only evidence rows that have not been superseded by a correction row.
 * Historical rows remain available for audit; only current heads participate in verification.
 * @param {EvidenceRow[]} [evidence]
 * @returns {EvidenceRow[]}
 */
export function currentEvidenceRows(evidence = []) {
  const superseded = new Set(
    evidence
      .map((item) => item?.correctionOfId ?? item?.correction_of_id)
      .filter((value) => value !== undefined && value !== null),
  );
  return evidence.filter((item) => !superseded.has(item?.id));
}

/**
 * @param {{ evidence?: EvidenceRow[], requiredFacts?: readonly string[] }} [options]
 */
export function evidenceDensity({ evidence = [], requiredFacts = CONSEQUENTIAL_FACTS } = {}) {
  if (!requiredFacts.length) return 0;
  const supported = new Set(
    currentEvidenceRows(evidence)
      .filter(
        (item) =>
          item && item.evidenceStatus === "supported" && item.reviewState === "verified" && Number(item.sourceTier) <= 2,
      )
      .map((item) => item.factKey),
  );
  const covered = requiredFacts.filter((key) => supported.has(key)).length;
  return Number((covered / requiredFacts.length).toFixed(4));
}

/**
 * @param {{
 *   evidence?: EvidenceRow[],
 *   requiredFacts?: readonly string[],
 *   editorialReviewCompleted?: boolean,
 *   published?: boolean,
 *   commercialInfluence?: boolean
 * }} [options]
 */
export function evaluateStrictVerification({
  evidence = [],
  requiredFacts = CONSEQUENTIAL_FACTS,
  editorialReviewCompleted = false,
  published = false,
  commercialInfluence = false,
} = {}) {
  const reasons = [];
  if (commercialInfluence) reasons.push("commercial_influence_forbidden");
  if (!editorialReviewCompleted) reasons.push("editorial_review_required");
  const current = currentEvidenceRows(evidence);

  for (const factKey of requiredFacts) {
    const rows = current.filter((item) => item?.factKey === factKey);
    if (rows.some((item) => ["conflicting", "unresolved", "withdrawn"].includes(item.evidenceStatus ?? ""))) {
      reasons.push(`conflict:${factKey}`);
      continue;
    }
    const supported = rows.some(
      (item) =>
        item.evidenceStatus === "supported" && item.reviewState === "verified" && Number(item.sourceTier) <= 2 && Boolean(item.verifiedAt),
    );
    if (!supported) reasons.push(`unsupported:${factKey}`);
  }

  void published;
  return { verified: reasons.length === 0, reasons, evidenceDensity: evidenceDensity({ evidence, requiredFacts }) };
}

// `verified` is intentionally absent from ordinary transition targets. Only the strict verifier may enter it.
const TRANSITIONS = Object.freeze({
  discovered: new Set(["source_captured", "invalid", "scam", "archived"]),
  source_captured: new Set(["structured", "source_unavailable", "invalid", "archived"]),
  structured: new Set(["editorial_review", "source_unavailable", "invalid", "archived"]),
  editorial_review: new Set(["reverify_required", "invalid", "scam", "source_unavailable"]),
  verified: new Set(["published", "monitored", "reverify_required", "closed", "withdrawn", "invalid", "scam", "source_unavailable"]),
  published: new Set(["monitored", "reverify_required", "closed", "withdrawn", "invalid", "scam", "source_unavailable"]),
  monitored: new Set(["reverify_required", "closed", "withdrawn", "invalid", "scam", "source_unavailable"]),
  reverify_required: new Set(["editorial_review", "closed", "withdrawn", "invalid", "scam", "source_unavailable"]),
  source_unavailable: new Set(["source_captured", "editorial_review", "reverify_required", "closed", "archived"]),
  closed: new Set(["source_captured", "reverify_required", "archived", "withdrawn"]),
  withdrawn: new Set(["archived"]),
  invalid: new Set(["archived"]),
  scam: new Set(["archived"]),
  archived: new Set([]),
});

export function canTransitionEditorialState(from, to) {
  if (!EDITORIAL_STATES.includes(from) || !EDITORIAL_STATES.includes(to)) return false;
  if (from === to) return true;
  return TRANSITIONS[from]?.has(to) ?? false;
}

export function nextStateAfterChanges(currentState, changes = []) {
  return changes.some((change) => ["material", "critical"].includes(change.materiality))
    ? "reverify_required"
    : currentState;
}
