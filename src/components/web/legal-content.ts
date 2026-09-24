/**
 * Policy pages (LegalPage board, Checklists "Legal & policy pages", note n7).
 * ONE template renders all 10. Body copy is deliberately a bracketed STRUCTURE for
 * counsel — never invented legal text. The launch checklist blocks go-live until
 * every placeholder is replaced and reviewed.
 */

export type SummaryIcon = "lock" | "ban" | "sparkles" | "trash" | "shield" | "scale" | "eye" | "refresh" | "user" | "mail" | "file" | "alert";

export interface PolicyVersion {
  v: string; // "1.2"
  date: string; // ISO
  summary: string;
  changes: Array<{ kind: "added" | "changed" | "removed"; text: string }>;
}

export type PolicySection =
  | { id: string; title: string; kind?: "text"; structure: string }
  | { id: string; title: string; kind: "cookies" };

export interface Policy {
  slug: string;
  title: string; // H1, e.g. "Privacy Policy"
  nav: string; // related-links label
  description: string; // meta description
  version: string; // current, e.g. "1.2"
  updated: string; // ISO
  upcoming?: { date: string; what: string; version: PolicyVersion };
  summary: Array<{ icon: SummaryIcon; title: string; body: string }>;
  sections: PolicySection[];
  versions: PolicyVersion[]; // newest first
}

const PH = (structure: string) => `[Legal copy — to be written and reviewed by counsel. Structure: ${structure}]`;
export const placeholder = PH;

const FIRST = (date = "2026-09-01"): PolicyVersion => ({ v: "1.0", date, summary: "First version", changes: [{ kind: "added", text: "First published version." }] });

export const POLICIES: Policy[] = [
  {
    slug: "privacy",
    title: "Privacy Policy",
    nav: "Privacy Policy",
    description: "What Providia collects, why, where it’s stored, who sees it and how to delete it.",
    version: "1.2",
    updated: "2026-09-24",
    upcoming: {
      date: "2026-10-24",
      what: "We’re adding details on AI processing.",
      version: {
        v: "1.3",
        date: "2026-10-24",
        summary: "Adds details on AI processing (draft, not yet in force)",
        changes: [
          { kind: "added", text: "Which profile fields and Vault files the AI model can read, and only when you pick them for a draft." },
          { kind: "added", text: "The AI sub-processor, where it processes data, and that your data isn’t used to train models." },
          { kind: "changed", text: "“How long we keep it” now lists AI draft history separately." },
        ],
      },
    },
    summary: [
      { icon: "lock", title: "Your documents are encrypted", body: "Only you see them unless you attach them to an application." },
      { icon: "ban", title: "We don’t sell your data", body: "Ever. Ads appear only on public articles." },
      { icon: "sparkles", title: "AI reads only what you allow", body: "Your data isn’t used to train AI models." },
      { icon: "trash", title: "Delete anytime", body: "One document, or your whole account (30-day grace)." },
    ],
    sections: [
      { id: "who-we-are", title: "Who we are", structure: PH("controller identity [Company legal name and address]; named data-protection contact; supervisory authorities (Nigeria Data Protection Commission under the NDPA 2023; EU/UK authorities under the GDPR/UK GDPR where they apply).") },
      { id: "what-we-collect", title: "What we collect", structure: PH("account data; profile and results; documents; usage data; device and IP (country detection only); payment data handled by our payment provider.") },
      { id: "why", title: "Why we use it", structure: PH("each purpose with its lawful basis — contract (running your account), consent (personalised matches, AI reading your profile, documents), legitimate interest (security, fraud and scam prevention); how to withdraw consent.") },
      { id: "documents", title: "Documents & results", structure: PH("separate explicit consent before the first upload or CGPA entry; what, why, where stored ([REGION]), who sees it; retention until deleted, or 30 days after account deletion; how to delete; “Used in” history.") },
      { id: "ai", title: "AI processing", structure: PH("the AI reads only the fields and Vault files you pick for a draft; sub-processor and location; no training on user data; drafts are yours to review — nothing is submitted for you.") },
      { id: "cookies", title: "Cookies we use", kind: "cookies" },
      { id: "sharing", title: "Sharing & processors", structure: PH("list of processors by category (hosting, email, payments, AI); no sale of personal data; disclosures required by law.") },
      { id: "transfers", title: "Transfers outside Nigeria", structure: PH("destinations, safeguards (NDPA transfer conditions, standard contractual clauses), how to get a copy.") },
      { id: "retention", title: "How long we keep it", structure: PH("retention per data category; 30-day grace after account deletion; what must be kept longer (receipts, the consent log) and why.") },
      { id: "rights", title: "Your rights", structure: PH("access, correction, deletion, portability, objection, withdrawal of consent; how to use them in Me › Privacy; response deadlines; right to complain to a regulator.") },
      { id: "children", title: "Children", structure: PH("minimum age; under-18 accounts with a guardian step where the law requires it; no personalised ads for under-18s, ever.") },
      { id: "contact", title: "Contact & complaints", structure: PH("data-protection contact [email]; complaint form with an ID and due date; regulator escalation.") },
    ],
    versions: [
      { v: "1.2", date: "2026-09-24", summary: "Added AI processing and document-retention details", changes: [{ kind: "added", text: "An “AI processing” section (structure for counsel)." }, { kind: "changed", text: "Documents & results now states retention: until deleted, or 30 days after account deletion." }] },
      { v: "1.1", date: "2026-09-10", summary: "Clarified cookie categories", changes: [{ kind: "changed", text: "Cookie categories now match the Preference Centre: analytics, personalisation, advertising, marketing messages." }] },
      FIRST(),
    ],
  },
  {
    slug: "cookies",
    title: "Cookie Policy",
    nav: "Cookie Policy",
    description: "Every cookie and local storage item Providia uses, by category, and how to change your choice.",
    version: "1.1",
    updated: "2026-09-10",
    summary: [
      { icon: "shield", title: "Only essentials by default", body: "Nothing optional runs until you choose." },
      { icon: "scale", title: "Reject is as easy as accept", body: "Same buttons, same size, same place." },
      { icon: "refresh", title: "Change your mind anytime", body: "Cookie settings is in every footer and in Me › Privacy." },
      { icon: "file", title: "Every choice is recorded", body: "With the date, policy version and region." },
    ],
    sections: [
      { id: "what", title: "What cookies and local storage are", structure: PH("plain explanation of cookies, localStorage and IndexedDB; first-party vs third-party.") },
      { id: "table", title: "Cookies we use", kind: "cookies" },
      { id: "categories", title: "Categories", structure: PH("strictly necessary; analytics; personalisation; advertising (public articles only); marketing messages (push, never SMS) — what each does and its legal basis.") },
      { id: "tcf", title: "Visitors in the EEA, UK and Switzerland", structure: PH("consent managed by a Google-certified CMP under IAB TCF v2.2; partners and purposes; objecting to legitimate interest.") },
      { id: "change", title: "Changing your choice", structure: PH("Cookie settings link; what happens on withdrawal (stops from the next request, cookies deleted, analytics IDs rotated, withdrawal logged).") },
    ],
    versions: [{ v: "1.1", date: "2026-09-10", summary: "Clarified cookie categories", changes: [{ kind: "changed", text: "Categories renamed to match the Preference Centre." }, { kind: "added", text: "“Marketing messages” category (push only, never SMS)." }] }, FIRST()],
  },
  {
    slug: "terms",
    title: "Terms of Service",
    nav: "Terms of Service",
    description: "The agreement between you and Providia.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "ban", title: "We never charge to apply", body: "Providia never asks for application fees or bank details." },
      { icon: "alert", title: "No guaranteed awards", body: "Scholarship providers decide. We help you prepare." },
      { icon: "user", title: "Your work stays yours", body: "You own your statements and documents." },
      { icon: "refresh", title: "Changes are announced", body: "Material changes 30 days before they take effect." },
    ],
    sections: [
      { id: "agreement", title: "The agreement", structure: PH("who the parties are; acceptance; minimum age and under-18 guardian rules.") },
      { id: "account", title: "Your account", structure: PH("accurate information; phone number required but never verified or used to log in; keeping your password safe.") },
      { id: "service", title: "What Providia does and doesn’t do", structure: PH("information and preparation tools; we don’t submit applications; providers make every decision; no guarantee of awards or admission.") },
      { id: "content", title: "Your content", structure: PH("you own your drafts and documents; the licence we need to store and show them to you; AI drafts are yours to review and edit.") },
      { id: "plans", title: "Plans and payments", structure: PH("Free and Providia Plus; prices in local currency; renewal; cancellation; see the Refund & Cancellation Policy.") },
      { id: "rules", title: "Rules", structure: PH("the Acceptable Use Policy; suspension and termination.") },
      { id: "liability", title: "Liability", structure: PH("disclaimers and limits as permitted by law.") },
      { id: "changes", title: "Changes to these terms", structure: PH("in-app banner and email for material changes, 30 days before they take effect; version history.") },
      { id: "law", title: "Governing law and disputes", structure: PH("governing law, venue, consumer rights that can’t be waived.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "disclaimer",
    title: "Disclaimer",
    nav: "Disclaimer",
    description: "What Providia can and can’t promise about scholarships, listings and AI drafts.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "alert", title: "No guarantee of awards", body: "Or of admission. Providers decide." },
      { icon: "eye", title: "Always check the official page", body: "Listings are checked and dated, but details change." },
      { icon: "shield", title: "Not affiliated unless stated", body: "We don’t represent scholarship providers." },
      { icon: "sparkles", title: "AI drafts need your review", body: "You edit, own and submit your application." },
    ],
    sections: [
      { id: "awards", title: "No guarantee of awards or admission", structure: PH("providers decide; match scores are guidance, not predictions.") },
      { id: "listings", title: "Accuracy of listings", structure: PH("sources and “Last verified” dates; details can change; always confirm on the official source.") },
      { id: "affiliation", title: "Affiliation", structure: PH("not affiliated with providers unless stated; sponsored listings are labelled.") },
      { id: "ai", title: "AI-assisted drafts", structure: PH("drafts must be reviewed; nothing is submitted for you; don’t sign on a referee’s behalf.") },
      { id: "scam", title: "Scam checks", structure: PH("automated checks can be wrong; a person reviews warnings; what to do if you’ve paid a scammer.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "ai-policy",
    title: "AI Usage & Data Policy",
    nav: "AI Usage & Data",
    description: "What Providia’s AI can see, who processes it, and why your data isn’t used for training.",
    version: "1.0",
    updated: "2026-09-01",
    upcoming: {
      date: "2026-10-24",
      what: "We’re naming the AI sub-processor and where it runs.",
      version: { v: "1.1", date: "2026-10-24", summary: "Names the AI sub-processor (draft, not yet in force)", changes: [{ kind: "added", text: "Sub-processor name, location and safeguards." }] },
    },
    summary: [
      { icon: "eye", title: "AI sees only what you pick", body: "The fields and Vault files you choose for that draft." },
      { icon: "ban", title: "No training on your data", body: "Your data isn’t used to train AI models." },
      { icon: "user", title: "You review everything", body: "Drafts are saved, never submitted for you." },
      { icon: "sparkles", title: "Articles are human-reviewed", body: "Researched with AI assistance and reviewed by a named editor." },
    ],
    sections: [
      { id: "what-ai-sees", title: "What the AI sees", structure: PH("only the profile fields and Vault files you pick for a draft; the “Let AI read my profile” consent; what is never sent.") },
      { id: "subprocessors", title: "Sub-processors", structure: PH("[AI provider] name, location, safeguards, retention on their side.") },
      { id: "training", title: "Training", structure: PH("user data is not used to train models; contractual basis.") },
      { id: "authorship", title: "Honest authorship", structure: PH("the AI asks three personal questions first; “You review before submitting”; letters are drafts for the referee to edit and sign.") },
      { id: "articles", title: "AI in our articles", structure: PH("researched with AI assistance and reviewed by a named editor; see the Editorial Policy.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "editorial",
    title: "Editorial Policy",
    nav: "Editorial Policy",
    description: "How Providia researches, checks, reviews and corrects every scholarship article.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "file", title: "Every listing has a source", body: "Linked to the official page, with a “Last verified” date." },
      { icon: "user", title: "A named editor reviews it", body: "AI assists research; a person approves what’s published." },
      { icon: "refresh", title: "Corrections are logged", body: "We fix mistakes quickly and say what changed." },
      { icon: "scale", title: "Sponsorship is labelled", body: "Paid listings meet the same verification rules." },
    ],
    sections: [
      { id: "process", title: "Research → AI assist → human review", structure: PH("the four editorial gates; nothing is published straight from the AI; the editor is named on every article.") },
      { id: "sources", title: "Sources and verification", structure: PH("official sources only; “Last verified” dates; items marked “verify” are never stated as fact.") },
      { id: "corrections", title: "Corrections log", structure: PH("how to report an error; response time; public corrections log.") },
      { id: "sponsorship", title: "Sponsorship and affiliate links", structure: PH("amber “Sponsored” label, never the green shield; affiliate disclosure; no effect on ranking.") },
      { id: "ads", title: "Advertising", structure: PH("ads only on public articles and hubs; never next to Warning listings or scam content; never inside the app.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "accessibility",
    title: "Accessibility Statement",
    nav: "Accessibility",
    description: "Providia’s accessibility target, known gaps and how to reach us.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "scale", title: "WCAG 2.2 AA is our target", body: "For every screen, in light and dark." },
      { icon: "user", title: "Built for cheap phones", body: "Large tap targets, reduced motion, text sizing." },
      { icon: "alert", title: "Known gaps are listed", body: "We say what isn’t right yet, and when it will be." },
      { icon: "mail", title: "Tell us what’s hard", body: "We reply to every accessibility report." },
    ],
    sections: [
      { id: "target", title: "Our target", structure: PH("WCAG 2.2 AA; how we test (automated checks, keyboard, screen readers, 390px phones).") },
      { id: "features", title: "What we’ve built in", structure: PH("reduced motion, text size, dark mode, 44px+ targets, visible focus, no information by colour alone.") },
      { id: "gaps", title: "Known gaps", structure: PH("list of known issues with dates for fixes.") },
      { id: "contact", title: "Contact", structure: PH("accessibility contact [email]; response time; enforcement procedure where applicable.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "security",
    title: "Security",
    nav: "Security",
    description: "How Providia protects your account and documents, and how to report a vulnerability.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "lock", title: "Encrypted document vault", body: "In transit and at rest." },
      { icon: "shield", title: "Passwords by default", body: "Email codes only for sign-up, new devices and resets." },
      { icon: "eye", title: "You see every device", body: "Sign out anywhere from Me › Security." },
      { icon: "mail", title: "Report a vulnerability", body: "Responsible disclosure, with a named contact." },
    ],
    sections: [
      { id: "encryption", title: "Encryption", structure: PH("HTTPS everywhere, HSTS; encryption at rest; key management.") },
      { id: "vault", title: "Vault design", structure: PH("per-user storage; access only when you attach a document to an application; deletion with a 10-second undo, then logged hard delete.") },
      { id: "account", title: "Account security", structure: PH("passwords by default; email codes (no SMS or WhatsApp, ever); trusted devices; login alerts; passkeys.") },
      { id: "disclosure", title: "Responsible disclosure", structure: PH("security contact [email]; scope; safe-harbour terms; response times.") },
      { id: "incidents", title: "Incidents", structure: PH("breach-response plan; 72-hour regulator notice; how we tell affected users.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "refunds",
    title: "Refund & Cancellation Policy",
    nav: "Refund & Cancellation",
    description: "How to cancel Providia Plus and when you can get a refund.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "refresh", title: "Cancel anytime in two taps", body: "One screen, the reason is optional." },
      { icon: "file", title: "You keep Plus until the end", body: "Of the period you paid for. Nothing is deleted." },
      { icon: "scale", title: "Refund rules in plain words", body: "When a refund applies and how long it takes." },
      { icon: "ban", title: "Never a fee to apply", body: "Scholarship applications are always free here." },
    ],
    sections: [
      { id: "cancel", title: "Cancelling", structure: PH("where to cancel (Me › Plan); what happens at the end of the period; nothing is deleted.") },
      { id: "refunds", title: "Refunds", structure: PH("eligibility, statutory cooling-off rights, how to request, processing time per payment method.") },
      { id: "failed", title: "Failed payments", structure: PH("retries, grace period, how to update the payment method.") },
      { id: "changes", title: "Price changes", structure: PH("advance notice; prices shown in local currency.") },
    ],
    versions: [FIRST()],
  },
  {
    slug: "acceptable-use",
    title: "Acceptable Use Policy",
    nav: "Acceptable Use",
    description: "What you can and can’t do with Providia.",
    version: "1.0",
    updated: "2026-09-01",
    summary: [
      { icon: "user", title: "Be yourself", body: "Your own account, your own story, your own documents." },
      { icon: "ban", title: "No fake letters", body: "Never sign on a referee’s behalf." },
      { icon: "alert", title: "No scams or spam", body: "Posting or promoting paid “guaranteed” schemes is banned." },
      { icon: "shield", title: "No misuse of the service", body: "No scraping, probing or bypassing limits." },
    ],
    sections: [
      { id: "honesty", title: "Honest applications", structure: PH("no impersonation; no forged documents or referee signatures; AI drafts reviewed by you.") },
      { id: "scams", title: "Scams and fraud", structure: PH("prohibited content; reporting; cooperation with authorities.") },
      { id: "service", title: "Using the service", structure: PH("rate limits, scraping, security testing outside the disclosure programme.") },
      { id: "enforcement", title: "Enforcement", structure: PH("warnings, suspension, termination, appeals.") },
    ],
    versions: [FIRST()],
  },
];

export function getPolicy(slug: string): Policy {
  const p = POLICIES.find((x) => x.slug === slug);
  if (!p) throw new Error(`Unknown policy: ${slug}`);
  return p;
}

/**
 * What THIS build actually stores on a device. Kept honest: the demo loads no
 * analytics, ad or marketing code, so those rows say "none".
 */
export const STORAGE_TABLE: Array<{ name: string; type: string; category: string; purpose: string; expires: string }> = [
  { name: "pv:state:v2", type: "Local storage", category: "Strictly necessary", purpose: "Your demo account, settings and saved items on this device — and your cookie choice with its date and policy version", expires: "Until you reset the demo or clear site data" },
  { name: "pv_country", type: "Cookie", category: "Strictly necessary", purpose: "Two-letter country code so we can show local scholarships. Your IP address is never stored", expires: "24 hours" },
  { name: "providia-vault", type: "IndexedDB", category: "Strictly necessary", purpose: "Documents you add to your Vault, kept in this browser only in the demo", expires: "Until you delete them or clear site data" },
  { name: "—", type: "—", category: "Analytics", purpose: "None in this build. Would load only with your consent", expires: "—" },
  { name: "—", type: "—", category: "Advertising", purpose: "None in this build. Ad slots are empty placeholders", expires: "—" },
];
