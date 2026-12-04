/**
 * Consent and privacy policy for OPTIONAL client analytics.
 * Necessary auth, security and payment logs belong to separate server flows.
 * No user-entered search words are sent; only a coarse fixed topic label.
 */
export function optionalAnalyticsAllowed(cookieConsent: unknown): boolean {
  if (!cookieConsent || typeof cookieConsent !== "object") return false;
  return (cookieConsent as { analytics?: unknown }).analytics === true;
}

const TOPIC_TERMS: readonly [string, readonly string[]][] = [
  ["scholarships", ["scholarship", "scholarships", "funding", "bursary", "fellowship", "grant", "grants"]],
  ["university", ["university", "universities", "college", "degree", "admission"]],
  ["career", ["career", "resume", "cv", "interview", "internship", "job", "jobs", "employment"]],
  ["ai", ["artificial intelligence", "ai", "machine learning", "automation", "prompt"]],
  ["data", ["excel", "spreadsheet", "sheets", "sql", "analytics", "data", "dashboard"]],
  ["web", ["website", "web development", "html", "css", "javascript", "react"]],
  ["creative", ["design", "video editing", "graphic", "motion", "figma", "canva"]],
  ["business", ["freelance", "business", "startup", "marketing", "sales"]],
  ["finance", ["budget", "finance", "financial", "payment", "accounting"]],
  ["security", ["security", "phishing", "cybersecurity", "privacy"]],
];

/**
 * Only return an allowlisted TOPIC bucket. A search such as
 * 'my HIV result + scholarships, phone +234...' becomes 'topic:scholarships'.
 * The original text, unknown words, and numbers are never transmitted.
 */
export function privacySafeSearchTopic(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const terms = raw.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!terms) return null;
  const padded = ` ${terms} `;
  for (const [category, words] of TOPIC_TERMS) {
    if (words.some(word => padded.includes(` ${word} `))) return `topic:${category}`;
  }
  return null;
}
