/** Shapes shared by the Insights API and page. */
export interface Row {
  label: string;
  n: number;
  visitors?: number;
}
export interface Report {
  visitors: number;
  views: number;
  avgVisitMs: number;
  bounceRate: number;
  signedInShare: number;
  installedShare: number;
  daily: Array<{ d: string; visitors: number; views: number }>;
  pages: Array<{ path: string; views: number; visitors: number; avg_ms: number | null }>;
  referrers: Row[];
  campaigns: Row[];
  countries: Row[];
  devices: Row[];
  browsers: Row[];
  hours: Array<{ h: number; n: number }>;
  events: Row[];
}
export interface Funnel {
  visitors: number;
  signups: number;
  onboarded: number;
  saved: number;
  applied: number;
  plus: number;
}
export interface Insights {
  days: number;
  report: Report;
  funnel: Funnel;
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
