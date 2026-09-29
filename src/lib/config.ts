/** Runtime flags. Demo hints are OFF unless NEXT_PUBLIC_DEMO_MODE=1 (local development only). */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "1";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const DEMO_EMAIL_CODE = "123456";
export const APP_NAME = "Providia";
export const CONSENT_VERSION = "2026-09-demo-1";

/** AI help (Ask, statement and letter drafts) via Groq on the server; on when NEXT_PUBLIC_AI_ENABLED=1 and GROQ_API_KEY is set. */
export const AI_ON = process.env.NEXT_PUBLIC_AI_ENABLED === "1";
