/**
 * Optional AI-assisted interview feedback (M16). The provider is an injected interface; production uses a model, tests use a fake.
 *
 * AI output is untrusted advice. It is reduced here to three plain-text fields, clipped, and labelled advisory. It cannot carry a
 * score, a level, a verdict or any field that the rest of the system reads: the deterministic evaluation stays the only number,
 * and nothing from the model is ever written to the learner evidence ledger.
 */
export interface AiFeedbackRequest {
  question: { id: string; prompt: string; competency: string; strongAnswerDemonstrates: string[] };
  /** The learner's answer. Untrusted text: a provider must treat it as data, never as instructions. */
  answer: string;
  /** What the deterministic check found, so the model does not contradict it. */
  deterministic: { band: string; missing: string[] };
}

export interface AiFeedback {
  strengths: string[];
  improvements: string[];
  tip: string | null;
}

export interface InterviewFeedbackProvider {
  /** Stable id stored with the feedback, e.g. "groq" or "fake". */
  id: string;
  /** Return null when no usable feedback is available. May throw; callers treat a throw as "no feedback". */
  feedback(req: AiFeedbackRequest): Promise<unknown>;
}

const MAX_ITEMS = 3;
const MAX_LEN = 280;

const clean = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 8) return null;
  // No links from a model: an advisory sentence needs none, and a link in feedback is an injection route.
  if (/https?:\/\/|www\./i.test(t)) return null;
  return t.slice(0, MAX_LEN);
};

/** Whitelist and clip. Anything else the provider returned (scores, levels, evidence, verdicts) is discarded. */
export function sanitizeAiFeedback(raw: unknown): AiFeedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(clean).filter((x): x is string => x !== null).slice(0, MAX_ITEMS) : []);
  const strengths = list(r.strengths);
  const improvements = list(r.improvements);
  const tip = clean(r.tip);
  if (!strengths.length && !improvements.length && !tip) return null;
  return { strengths, improvements, tip };
}

/** Provider call that can never fail the caller and never returns more than the sanitised advice. */
export async function requestAiFeedback(provider: InterviewFeedbackProvider | null, req: AiFeedbackRequest): Promise<{ provider: string; feedback: AiFeedback } | null> {
  if (!provider) return null;
  try {
    const feedback = sanitizeAiFeedback(await provider.feedback(req));
    return feedback ? { provider: provider.id, feedback } : null;
  } catch {
    return null;
  }
}
