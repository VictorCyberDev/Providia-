export interface HelpArticle {
  id: string;
  q: string;
  a: string;
  link?: { href: string; label: string };
  popular?: boolean;
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: "code",
    popular: true,
    q: "I didn’t get my code",
    a: "Codes only ever go to your email, never SMS or WhatsApp. Check Spam or Promotions, and wait 60 seconds before asking for a new one. Only the latest code works, and it expires after 10 minutes. On a device you’ve used before, log in with your password instead. In this demo the code is always 123456.",
    link: { href: "/app/me/security", label: "Check your email address" },
  },
  {
    id: "real",
    popular: true,
    q: "Is this scholarship real?",
    a: "Real scholarships never ask you to pay to apply. Paste any link or message into Check this scholarship and we’ll show which of the 6 warning signs match. Automated checks can be wrong, so always confirm on the official website.",
    link: { href: "/app/check", label: "Check a scholarship" },
  },
  {
    id: "ai",
    popular: true,
    q: "How does AI drafting work?",
    a: "The AI asks you 3 personal questions first, then suggests a draft in your own voice. You review and edit everything. “Use this draft” only saves it: you submit on the official portal yourself. It reads only the fields and files you pick for that draft, and your data is never used to train it.",
  },
  {
    id: "delete",
    popular: true,
    q: "Deleting my data",
    a: "Go to Me › Privacy & Data › Delete account and data. There’s a 30-day grace period: log in before it ends to cancel. Download a copy first if you want one. We keep payment receipts because tax law requires it, and nothing else.",
    link: { href: "/app/me/privacy/delete", label: "Open account deletion" },
  },
  {
    id: "phone",
    q: "Why do you need my phone number?",
    a: "Only so scholarship support can reach you about an application if you ask, and to help confirm it’s you if you lose your email. We never verify it, never use it to log in, and never send SMS or WhatsApp.",
  },
  {
    id: "reminders",
    q: "How do reminders work?",
    a: "Reminders arrive in the app first. You can add push on this device and an optional weekly email digest. Quiet hours hold everything until morning. Choose what you’re reminded about in Routines.",
    link: { href: "/app/me/notifications", label: "Notification settings" },
  },
  {
    id: "match",
    q: "How is my match score worked out?",
    a: "We compare each opportunity with your level, course, results and country. Tap a score to see which checks passed. If Personalise matches is off, we only use your country and level.",
  },
  {
    id: "plus",
    q: "What’s in Providia Plus?",
    a: "AI drafts and refinements with no monthly limit, the recommendation letter builder, no cap on Vault documents and priority deadline Routines. Finding scholarships, articles and Scam Shield stay free. Plus is paid in advance and does not renew automatically.",
    link: { href: "/app/plan", label: "See plans" },
  },
  {
    id: "cookies",
    q: "What’s the difference between cookie settings and consents?",
    a: "Cookie settings are for this device (analytics, ads on public articles). Consents are for your account (personalised matches, AI reading your profile) and follow you to any device. They’re separate on purpose.",
    link: { href: "/app/me/privacy", label: "Privacy & Data" },
  },
];

export const CHANGELOG = [
  { v: "v1.4", date: "22 Sep", title: "Check this scholarship", body: "Paste any link or message to check it for scam signs." },
  { v: "v1.3", date: "12 Sep", title: "CGPA calculator", body: "Now supports 4.0 and 5.0 scales, and duplicating semesters." },
  { v: "v1.2", date: "1 Sep", title: "Faster on slow networks", body: "Uploads resume where they stopped." },
  { v: "v1.1", date: "18 Aug", title: "Quiet hours", body: "Reminders wait until morning, so nothing buzzes at night." },
  { v: "v1.0", date: "4 Aug", title: "Providia is here", body: "Matches for your level and course, with a Vault for your documents." },
];
