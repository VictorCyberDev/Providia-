/** Shapes shared by the Insights API and page. */
export interface Row {
  label: string;
  n: number;
  visitors?: number;
  sessions?: number;
}
export interface Report {
  /** Legacy privacy-preserving visitor-days. One daily visitor hash cannot link across days. */
  visitors: number;
  visitorDays?: number;
  views: number;
  avgVisitMs: number;
  bounceRate: number;
  signedInShare: number;
  installedShare: number;
  /** M1 browser-session metrics. Session ids live in sessionStorage only. */
  sessions?: number;
  sessionStart?: string | null;
  sessionCoveragePct?: number;
  avgSessionMs?: number;
  sessionBounceRate?: number;
  signedInSessionShare?: number;
  installedSessionShare?: number;
  daily: Array<{ d: string; visitors: number; views: number; sessions?: number }>;
  pages: Array<{ path: string; views: number; visitors: number; sessions?: number; avg_ms: number | null }>;
  referrers: Row[];
  campaigns: Row[];
  countries: Row[];
  devices: Row[];
  browsers: Row[];
  hours: Array<{ h: number; n: number }>;
  events: Row[];
}
export interface Funnel {
  /** Browser sessions measured over exactly the same window as the new-account stages below. */
  sessions: number;
  measurementStart: string | null;
  signups: number;
  onboarded: number;
  saved: number;
  applied: number;
  plus: number;
}
export interface SeoFunnelRow {
  source: string;
  landing_page: string;
  landing_sessions: number;
  organic_landing_sessions: number;
  opportunity_view_sessions: number;
  save_intent_sessions: number;
  eligibility_intent_sessions: number;
  eligibility_check_sessions: number;
  attributed_signups: number;
  attributed_users_with_save_action: number;
  attributed_users_with_eligibility_intent: number;
  attributed_users_with_eligibility_check: number;
  attributed_paid_users: number;
}
export interface Insights {
  days: number;
  report: Report;
  funnel: Funnel;
  seoFunnel: SeoFunnelRow[];
  tips: Array<{ title: string; body: string }>;
}
export interface Advice {
  title: string;
  why: string;
  action: string;
}

export const FEATURE_NAMES: Record<string, string> = {
  signup_email: "Sign-up (email)",
  signup_google: "Sign-up (Google)",
  onboarding_done: "Finished onboarding",
  save_scholarship: "Saved a scholarship",
  start_application: "Started an application",
  search: "Searched",
  letter_start: "Started a letter",
  letter_ai_draft: "AI letter draft",
  referee_link: "Referee link copied",
  referee_link_email: "Referee link emailed",
  statement_ai_draft: "AI statement draft",
  statement_check: "Statement check",
  interview_start: "Interview practice",
  interview_answer: "Interview answer feedback",
  cv_polish: "CV bullets (AI)",
  cv_download: "CV downloaded",
  vault_add: "Vault document added",
  scam_check: "Scam check",
  install_prompt: "Install button tapped",
  install_app: "App installed",
  upgrade_click: "Tapped an upgrade button",
  trial_start: "Started the free Plus trial",
  checkout_start: "Opened Paystack checkout",
  checkout_success: "Paid for Plus",
  goal_added: "Added a goal",
};
