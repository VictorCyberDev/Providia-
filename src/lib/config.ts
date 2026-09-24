/** Runtime flags. Demo mode is ON unless explicitly disabled with NEXT_PUBLIC_DEMO_MODE=0. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== "0";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const DEMO_EMAIL_CODE = "123456";
export const APP_NAME = "Providia";
export const CONSENT_VERSION = "2026-09-demo-1";
