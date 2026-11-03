/**
 * Safe structured context for Ask. Only these fields ever leave the device: no document contents, no essay text, no
 * identifiers, no contact details. The server re-sanitises it, so a modified client cannot smuggle more through.
 */
export interface AskContext {
  page?: "home" | "scholarships" | "scholarship" | "applications" | "application" | "profile" | "other";
  opportunityId?: string;
  educationCountry?: string;
  level?: string;
  field?: string;
  /** The Next Best Action, as shown to the person. */
  next?: { title: string; explanation: string };
  /** Why this scholarship matches (labels and the readable reasons already shown on screen). */
  match?: { headline: string; why: string; missing?: string };
  /** Requirement labels and statuses only. */
  requirements?: Array<{ label: string; status: string }>;
}

const cut = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, n) : undefined);
const PAGES = new Set(["home", "scholarships", "scholarship", "applications", "application", "profile", "other"]);

export function sanitizeAskContext(raw: unknown): AskContext {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: AskContext = {};
  if (typeof r.page === "string" && PAGES.has(r.page)) out.page = r.page as AskContext["page"];
  const id = cut(r.opportunityId, 160);
  if (id && /^[a-z0-9-]+$/i.test(id)) out.opportunityId = id;
  const c = cut(r.educationCountry, 2);
  if (c && /^[A-Z]{2}$/.test(c)) out.educationCountry = c;
  const lvl = cut(r.level, 20);
  if (lvl && /^(secondary|undergraduate|postgraduate)$/.test(lvl)) out.level = lvl;
  const f = cut(r.field, 60);
  if (f) out.field = f;
  const n = r.next as Record<string, unknown> | undefined;
  if (n && typeof n === "object") {
    const t = cut(n.title, 120), e = cut(n.explanation, 300);
    if (t && e) out.next = { title: t, explanation: e };
  }
  const m = r.match as Record<string, unknown> | undefined;
  if (m && typeof m === "object") {
    const h = cut(m.headline, 40), w = cut(m.why, 400);
    if (h && w) out.match = { headline: h, why: w, ...(cut(m.missing, 200) ? { missing: cut(m.missing, 200)! } : {}) };
  }
  if (Array.isArray(r.requirements)) {
    out.requirements = r.requirements.slice(0, 12).flatMap((q) => {
      const o = q as Record<string, unknown>;
      const label = cut(o?.label, 100), status = cut(o?.status, 30);
      return label && status ? [{ label, status }] : [];
    });
  }
  return out;
}

/** Text block for the model. Plain facts the person can already see on screen. */
export function describeAskContext(c: AskContext): string {
  const lines: string[] = [];
  if (c.educationCountry || c.level || c.field) lines.push(`Student: studies in ${c.educationCountry ?? "an unstated country"}, level ${c.level ?? "unstated"}${c.field ? `, field ${c.field}` : ""}.`);
  if (c.page) lines.push(`They are on the ${c.page} screen.`);
  if (c.next) lines.push(`Providia's suggested next step: ${c.next.title}. ${c.next.explanation}`);
  if (c.match) lines.push(`Match: ${c.match.headline}. ${c.match.why}${c.match.missing ? ` Missing: ${c.match.missing}` : ""}`);
  if (c.requirements?.length) lines.push(`Requirements: ${c.requirements.map((r) => `${r.label} (${r.status})`).join("; ")}.`);
  return lines.join("\n");
}

/**
 * Deterministic answers for the two questions we can answer exactly from product state. Grounded in what is on screen;
 * returns null for anything else so the model (or the official page) answers.
 */
export function answerLocally(question: string, c: AskContext): string | null {
  const q = question.toLowerCase();
  if (/(what (should|do) i do|what'?s next|next step|where do i start)/.test(q) && c.next) return `${c.next.title}. ${c.next.explanation}`;
  if (/(why).*(match|fit|showing|recommend)/.test(q) && c.match) return `${c.match.headline}. ${c.match.why}`;
  return null;
}
