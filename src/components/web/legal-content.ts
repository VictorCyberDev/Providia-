/**
 * Policy pages (one template renders all 10). Plain-language drafts written for Providia's launch in
 * Nigeria under the Nigeria Data Protection Act 2023 (NDPA), with GDPR/UK GDPR notes for visitors there.
 * Company facts, providers and prices come from src/lib/company.ts so they stay consistent everywhere.
 * Have a Nigerian lawyer review before relying on them.
 */
import { COMPANY, PLUS, PROVIDERS, contactLine } from "@/lib/company";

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
  /** `structure` holds the section text; paragraphs are separated by a blank line. */
  sections: PolicySection[];
  versions: PolicyVersion[]; // newest first
}

const EFFECTIVE = "2026-09-26";
const FIRST = (date = EFFECTIVE): PolicyVersion => ({ v: "1.0", date, summary: "First published version", changes: [{ kind: "added", text: "First published version." }] });
const P = (...paras: string[]) => paras.join("\n\n");

const WE = `${COMPANY.legalName}${COMPANY.address ? `, ${COMPANY.address}` : `, ${COMPANY.country}`}`;
const PLUS_MONTHS = `${PLUS.monthOptions.slice(0, -1).join(", ")} or ${PLUS.monthOptions[PLUS.monthOptions.length - 1]} months`;

export const POLICIES: Policy[] = [
  {
    slug: "privacy",
    title: "Privacy Policy",
    nav: "Privacy Policy",
    description: "What Providia collects, why, where it’s stored, who sees it and how to delete it.",
    version: "1.1",
    updated: "2026-10-08",
    summary: [
      { icon: "lock", title: "Your documents are private", body: "Stored in a private area that only your account can read, and never shared unless you choose to." },
      { icon: "ban", title: "We don’t sell your data", body: "Ever. Ads appear only on public articles, never inside your account." },
      { icon: "sparkles", title: "AI reads only what you pick", body: "And your data isn’t used to train AI models." },
      { icon: "trash", title: "Delete anytime", body: "One document or your whole account, with a 30-day grace period." },
    ],
    sections: [
      {
        id: "who-we-are",
        title: "Who we are",
        structure: P(
          `Providia is run by ${WE} (“Providia”, “we”, “us”). We decide how and why your personal data is used, which makes us the data controller under the Nigeria Data Protection Act 2023 (NDPA).`,
          `Questions or requests about your data: ${contactLine("privacy")}. If you’re not satisfied with our answer you can complain to the Nigeria Data Protection Commission (NDPC). If you live in the EU or UK, you can also complain to your local data-protection authority.`,
        ),
      },
      {
        id: "what-we-collect",
        title: "What we collect",
        structure: P(
          "Account data: your name, email address, password (stored only as a secure hash) and, if you sign in with Google, your Google account email and name.",
          "Profile data you give us: country, level of study, course, institution, year, results such as CGPA or exam scores, interests and goals. You choose what to fill in.",
          "Documents you upload to your Vault, such as transcripts, certificates or ID, and the drafts you write: personal statements, letters and answers to guided questions.",
          "Referral data: the referral link you signed up with, and the people who sign up with yours.",
          "Free-trial check: when you start the free Plus trial, we keep a coded version of your network address (made with a secret key so the address can’t be read back from it; never the address itself), so the same network can’t claim the trial again and again. We delete it after 12 months (legitimate interests: preventing abuse of the free trial).",
          "Payment data: when you buy Providia Plus, our payment provider handles your card or bank details. We receive only the payment status, amount, date and the last four digits of a card.",
          "Usage and device data: the pages and features you use, your device type and browser, and your approximate country, which we work out from your network so we can show local scholarships. We don’t store your IP address for this.",
          "Anonymous visit counts: to see how many people visit, which pages and features are used, for how long and where visitors come from, we count visits without cookies or anything stored on your device. Each visit gets a code made from a key that changes every day, so a visit can’t be linked to you or to your visits on other days, and your IP address is never stored. When you search the opportunity list we also count the words you searched for and whether anything was found, with the same daily code and never tied to your account; terms that look like personal details are discarded, and a term is only used in totals once several different visitors have searched it. If you join through an invite link, we remember who invited you and, to prevent fake accounts, compare a one-way code of your network with the inviter's; the inviter never sees who you are. We count whether invited accounts became active. Providia widgets embedded on other sites set no cookies and record only an anonymous load count per partner. We use these totals to improve Providia and plan our marketing (legitimate interests).",
        ),
      },
      {
        id: "why",
        title: "Why we use it",
        structure: P(
          "To run your account and give you the service you signed up for (contract): matching you to opportunities, keeping your applications, Vault and drafts, sending sign-in codes and reminders you asked for, and handling Plus payments and referral rewards.",
          "With your consent: reading your profile or selected documents to draft text with AI, personalised recommendations, analytics, personalised advertising on public pages and marketing messages. You can withdraw consent at any time in Me › Privacy or Cookie settings; this doesn’t affect what we did before.",
          "For our legitimate interests, balanced against your rights: keeping Providia secure, detecting fraud and scams (including referral abuse), fixing bugs, improving features and counting visits anonymously (without cookies) to plan our marketing.",
          "To meet legal obligations: keeping payment records, answering lawful requests from authorities and handling data-protection requests.",
        ),
      },
      {
        id: "documents",
        title: "Documents & results",
        structure: P(
          "We ask for your agreement before your first document upload or results entry. Documents are stored in your private Vault, which only your account can read, and our storage provider encrypts them at rest. They are used only when you attach them to an application or pick them for an AI draft.",
          `Documents are stored with our database provider in the ${PROVIDERS.database.where}. We keep them until you delete them. If you delete your account, they are erased 30 days later.`,
        ),
      },
      {
        id: "ai",
        title: "AI processing",
        structure: P(
          `Some features use an AI model run by ${PROVIDERS.ai.who}. When you ask for a draft, we send only the answers, profile fields and documents you choose for that draft. Our provider processes it to produce the draft and doesn’t use it to train its models.`,
          "AI drafts are suggestions. You review, edit and decide what to submit; Providia never submits anything for you. Recommendation-letter drafts are for your referee to edit and approve.",
        ),
      },
      { id: "cookies", title: "Cookies we use", kind: "cookies" },
      {
        id: "sharing",
        title: "Sharing & processors",
        structure: P(
          `We share data only with service providers that help us run Providia, under contracts that require them to protect it: hosting (${PROVIDERS.hosting.who}), database and file storage (${PROVIDERS.database.who}), email delivery (${PROVIDERS.email.who}), AI drafting (${PROVIDERS.ai.who}) and payments (${PROVIDERS.payments.who}). Advertising and analytics partners receive data only if you consent to those cookie categories.`,
          "We don’t sell your personal data. We don’t share your profile, documents or drafts with scholarship providers, schools or referees unless you send them yourself, for example by sharing a letter link with your referee.",
          "We may disclose data where the law requires it, or to protect the safety of our users and the public.",
        ),
      },
      {
        id: "transfers",
        title: "Transfers outside Nigeria",
        structure: P(
          "Some of our providers store or process data outside Nigeria, mainly in the European Union and the United States. We transfer data only where the NDPA allows it: to countries with adequate protection, or under contractual safeguards such as standard contractual clauses, or where the transfer is necessary to provide the service you asked for.",
          `You can ask for details of these safeguards: ${contactLine("privacy")}.`,
        ),
      },
      {
        id: "retention",
        title: "How long we keep it",
        structure: P(
          "Account, profile, applications, drafts and documents: while your account is open. When you delete your account we keep it for a 30-day grace period so you can change your mind, then erase it.",
          "Payment records: 6 years, because tax law requires it. Consent records: as long as needed to show what you agreed to. Security logs and free-trial network codes: up to 12 months.",
        ),
      },
      {
        id: "rights",
        title: "Your rights",
        structure: P(
          "You can ask to access, correct or delete your data, receive a copy in a portable format, object to or restrict how we use it, and withdraw consent. Most of this you can do yourself in Me › Privacy: download your data, edit your profile, delete documents or delete your account.",
          `For anything else, ${contactLine("privacy")}. We reply within 30 days. You can also complain to the Nigeria Data Protection Commission.`,
        ),
      },
      {
        id: "children",
        title: "Young people",
        structure: P(
          "Providia is for students, including secondary-school students under 18. Everyone gets the same service and the same protections described in this policy.",
          "If you’re under 18, we encourage you to use Providia with a parent or guardian’s knowledge. A parent or guardian can contact us to see, correct or delete a young person’s data.",
        ),
      },
      {
        id: "contact",
        title: "Contact & complaints",
        structure: P(
          `To contact our data-protection lead, ${contactLine("privacy")}. You can also raise a privacy complaint in Me › Privacy › Raise a complaint; you get a reference number and a reply date.`,
          "If you’re not satisfied, you can complain to the Nigeria Data Protection Commission (ndpc.gov.ng).",
        ),
      },
    ],
    versions: [{ v: "1.1", date: "2026-10-08", summary: "Free-trial network check", changes: [{ kind: "added", text: "We keep a coded version of your network address when you start the free trial, so it can’t be claimed repeatedly. Deleted after 12 months." }] }, FIRST()],
  },
  {
    slug: "cookies",
    title: "Cookie Policy",
    nav: "Cookie Policy",
    description: "Every cookie and local storage item Providia uses, by category, and how to change your choice.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "shield", title: "Only essentials by default", body: "Nothing optional runs until you choose." },
      { icon: "scale", title: "Reject is as easy as accept", body: "Same buttons, same size, same place." },
      { icon: "refresh", title: "Change your mind anytime", body: "Cookie settings is in every footer and in Me › Privacy." },
      { icon: "file", title: "Every choice is recorded", body: "With the date and policy version." },
    ],
    sections: [
      {
        id: "what",
        title: "What cookies and local storage are",
        structure: P(
          "Cookies are small files a website saves in your browser. Local storage and IndexedDB are similar browser storage that apps use to remember things on your device.",
          "First-party items are set by Providia. Third-party items are set by other companies, such as advertising partners, and only load if you allow that category.",
        ),
      },
      { id: "table", title: "Cookies we use", kind: "cookies" },
      {
        id: "categories",
        title: "Categories",
        structure: P(
          "Strictly necessary: keep you signed in, remember your cookie choice and your country, and keep the app secure. These can’t be switched off because Providia wouldn’t work without them.",
          "Analytics: help us understand which features are used so we can improve them. Only with your consent. (Our own anonymous visit counts use no cookies or device storage, so they don’t need this setting.)",
          "Personalisation: remember preferences that tailor what you see. Only with your consent.",
          "Advertising: used by advertising partners on our public articles and hubs, never inside your account. Without consent, any ads shown are not personalised.",
          "Marketing messages: push notifications about new features and offers. Only with your consent. We never use SMS or WhatsApp.",
        ),
      },
      {
        id: "tcf",
        title: "Visitors in the EEA, UK and Switzerland",
        structure: "If you visit from these regions, optional cookies stay off until you opt in, and you can refuse them as easily as you accept them. Where an advertising partner relies on legitimate interest, you can object in Cookie settings.",
      },
      {
        id: "change",
        title: "Changing your choice",
        structure: "Open Cookie settings from any page footer or from Me › Privacy. When you withdraw consent, optional items stop from your next page load and we delete the ones we set.",
      },
    ],
    versions: [FIRST()],
  },
  {
    slug: "terms",
    title: "Terms of Service",
    nav: "Terms of Service",
    description: "The agreement between you and Providia.",
    version: "1.2",
    updated: "2026-10-16",
    summary: [
      { icon: "ban", title: "We never charge to apply", body: "Providia never asks for application fees or bank details for a scholarship." },
      { icon: "alert", title: "No guaranteed awards", body: "Scholarship providers decide. We help you find and prepare." },
      { icon: "user", title: "Your work stays yours", body: "You own your statements, letters and documents." },
      { icon: "refresh", title: "Changes are announced", body: "Material changes 30 days before they take effect." },
    ],
    sections: [
      {
        id: "agreement",
        title: "The agreement",
        structure: P(
          `These terms are an agreement between you and ${WE}. By creating an account or using Providia you accept them, together with our Privacy Policy and Acceptable Use Policy.`,
          "Providia is for students of every age. If you’re under 18, please use it with a parent or guardian’s knowledge.",
        ),
      },
      {
        id: "account",
        title: "Your account",
        structure: "Give accurate information and keep it up to date. Keep your password private and tell us if you think someone else has used your account. You’re responsible for what happens in your account. One account per person.",
      },
      {
        id: "service",
        title: "What Providia does and doesn’t do",
        structure: P(
          "Providia helps you find scholarships and other opportunities, check them for scam signs, organise your documents and prepare applications with guided and AI-assisted tools.",
          "We don’t submit applications for you and we aren’t the provider of any scholarship unless we clearly say so. Providers make every decision. We can’t guarantee any award, admission or result, and listings can change or close without notice, so always check the official page before you apply.",
        ),
      },
      {
        id: "content",
        title: "Your content",
        structure: P(
          "You own the drafts, answers and documents you put in Providia. You give us permission to store, process and display them only to run the service for you.",
          "AI drafts are suggestions for you to review and edit. You’re responsible for what you submit. Recommendation letters must be reviewed and approved by your referee; never sign on their behalf.",
        ),
      },
      {
        id: "plans",
        title: "Plans and payments",
        structure: P(
          `Providia is free to use. Providia Plus is billed through ${PROVIDERS.payments.who} at the price and in the currency shown on the Pricing page and at checkout, per month of Plus you buy. You pay in advance for ${PLUS_MONTHS} at a time. Plus does not renew automatically: when the period you paid for ends, your account returns to the free plan unless you pay again. Prices include VAT where it applies.`,
          "Because Plus does not renew automatically, there is nothing to cancel and you are not charged again unless you choose to pay again. You keep Plus until the end of the period you’ve paid for. Refunds follow our Refund & Cancellation Policy.",
          "Free trial: you can try Plus free for 7 days, and no card is needed to start it. Each account can have one trial, and each network (internet connection) can start one trial in any 12 months. Creating extra accounts to get more trials isn’t allowed.",
        ),
      },
      {
        id: "referrals",
        title: "Referral programme",
        structure: P(
          `Every account gets a personal invite link. When enough people create a Providia account with your link and confirm their email, you get Providia Plus free for ${PLUS.referralRewardMonths} months, automatically. Your progress tracker in the app shows how close you are.`,
          "Only genuine new users count: one account per person, with a confirmed email, who hasn’t had a Providia account before. Invites to yourself, fake or duplicate accounts, paid sign-ups, spam or misleading promotion don’t count and can lead to the reward being withdrawn and the account suspended.",
          "We may change or end the referral programme, or the number of sign-ups needed, with notice in the app. Rewards you’ve already earned stay yours. Rewards have no cash value and can’t be transferred.",
        ),
      },
      {
        id: "rules",
        title: "Rules",
        structure: "Follow the Acceptable Use Policy. We may suspend or close an account that breaks these terms, puts other users at risk or is used for fraud. Where we can, we’ll tell you why and let you respond first.",
      },
      {
        id: "liability",
        title: "Liability",
        structure: P(
          "We work hard to keep listings accurate and the service available, but Providia is provided as it is, and details from third parties can be wrong or change.",
          "To the extent the law allows, we’re not liable for indirect losses, for decisions made by scholarship providers, or for losses from relying on a listing without checking the official page. Our total liability to you is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits rights you have under Nigerian consumer-protection law that can’t be excluded.",
        ),
      },
      {
        id: "changes",
        title: "Changes to these terms",
        structure: "If we make a material change, we’ll tell you in the app and by email at least 30 days before it takes effect. Every version is kept in the version history below.",
      },
      {
        id: "law",
        title: "Governing law and disputes",
        structure: `These terms are governed by the laws of the Federal Republic of Nigeria. If there’s a problem, contact us first (${contactLine("legal")}) and we’ll try to resolve it. If we can’t, the courts of Nigeria have jurisdiction, without removing any right you have to bring a claim where you live.`,
      },
    ],
    versions: [{ v: "1.2", date: "2026-10-16", summary: "Plus is prepaid and does not renew automatically", changes: [{ kind: "changed", text: "Plus is paid in advance for 1, 3 or 12 months and does not renew automatically (the Terms said it renewed monthly)." }, { kind: "changed", text: "Removed the instruction to cancel in Me › Plan: there is nothing to cancel." }, { kind: "changed", text: "The free trial wording now says no card is needed and that each account has one trial." }] }, { v: "1.1", date: "2026-10-08", summary: "Referral reward is now 3 months", changes: [{ kind: "changed", text: "Reaching the referral goal now gives 3 months of Plus (was 12)." }, { kind: "added", text: "The free 7-day trial is once per account and once per network in any 12 months." }] }, FIRST()],
  },
  {
    slug: "disclaimer",
    title: "Disclaimer",
    nav: "Disclaimer",
    description: "What Providia can and can’t promise about scholarships, listings and AI drafts.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "alert", title: "No guarantee of awards", body: "Or of admission. Providers decide." },
      { icon: "eye", title: "Always check the official page", body: "Listings are checked and dated, but details change." },
      { icon: "shield", title: "Not affiliated unless stated", body: "We don’t represent scholarship providers." },
      { icon: "sparkles", title: "AI drafts need your review", body: "You edit, own and submit your application." },
    ],
    sections: [
      { id: "awards", title: "No guarantee of awards or admission", structure: "Scholarship providers and schools make every decision. Match scores show how well your profile fits a listing’s stated requirements; they aren’t predictions of success." },
      { id: "listings", title: "Accuracy of listings", structure: "Every listing links to its official source and shows when we last checked it. Deadlines, amounts and requirements can change without notice, so confirm details on the official page before applying. Items marked “check the official page” couldn’t be confirmed by us." },
      { id: "affiliation", title: "Affiliation", structure: "Providia isn’t affiliated with, endorsed by or acting for any scholarship provider, school or university unless we clearly say so. Names and logos belong to their owners. Sponsored listings are always labelled." },
      { id: "ai", title: "AI-assisted drafts", structure: "AI drafts can contain mistakes. Review and edit everything before you use it. Nothing is submitted for you, and letters must be approved and signed by your referee, never by you on their behalf." },
      { id: "scam", title: "Scam checks", structure: `Scam Shield uses automated checks and human review, but no check is perfect. Never pay an application fee or share bank details to get a scholarship. If you think you’ve been scammed, report it in the app and to your bank, and ${contactLine("support")}.` },
    ],
    versions: [FIRST()],
  },
  {
    slug: "ai-policy",
    title: "AI Usage & Data Policy",
    nav: "AI Usage & Data",
    description: "What Providia’s AI can see, who processes it, and why your data isn’t used for training.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "eye", title: "AI sees only what you pick", body: "The answers, fields and Vault files you choose for that draft." },
      { icon: "ban", title: "No training on your data", body: "Your data isn’t used to train AI models." },
      { icon: "user", title: "You review everything", body: "Drafts are saved, never submitted for you." },
      { icon: "sparkles", title: "Articles are human-reviewed", body: "Researched with AI assistance, checked before publishing." },
    ],
    sections: [
      { id: "what-ai-sees", title: "What the AI sees", structure: "Only what you pick for a draft: your answers to the guided questions, the profile fields you allow (“Let AI read my profile”) and any Vault files you select. Passwords, payment data and documents you haven’t selected are never sent." },
      { id: "subprocessors", title: "Sub-processors", structure: `Drafting runs on a model provided by ${PROVIDERS.ai.who}, processed in the ${PROVIDERS.ai.where}, under a contract that limits use of your data to producing your draft and keeping the service secure.` },
      { id: "training", title: "Training", structure: "Your data isn’t used to train AI models, by us or by our AI provider." },
      { id: "authorship", title: "Honest authorship", structure: "Before drafting a personal statement, the AI asks you three personal questions and builds on your own words. Every AI output is labelled. You review before submitting. Letters are drafts for your referee to edit, approve and sign." },
      { id: "articles", title: "AI in our articles", structure: "Opportunity listings and articles are researched with AI assistance from official sources and checked before publishing. See the Editorial Policy for how we verify and correct them." },
    ],
    versions: [FIRST()],
  },
  {
    slug: "editorial",
    title: "Editorial Policy",
    nav: "Editorial Policy",
    description: "How Providia researches, checks, updates and corrects every opportunity listing.",
    version: "1.2",
    updated: "2026-12-28",
    summary: [
      { icon: "file", title: "Every listing has a source", body: "Linked to the official page, with a “Last checked” date." },
      { icon: "refresh", title: "Every check is dated", body: "New opportunities are added and closed ones removed." },
      { icon: "shield", title: "Scam checks on everything", body: "Warning signs are flagged, never promoted." },
      { icon: "scale", title: "Sponsorship is labelled", body: "Paid listings meet the same rules." },
    ],
    sections: [
      { id: "process", title: "How listings are made", structure: "Each listing is tied to a named programme and application cycle. Our collectors help discover and structure new calls; the provider’s own notice remains the controlling source. We record the programme type, eligible applicants, study or work level, destination, deadline, benefits, application route and the date of the latest source check. Pages marked as automated summaries have not received a human editorial review. A human review or named byline appears only when a person has actually reviewed and approved the published copy. We do not turn an unknown detail into a confident claim." },
      { id: "sources", title: "Sources, attribution and check dates", structure: "We prioritise the provider’s own programme page, official application portal, government notice or university page. Secondary reporting may help us discover a call or identify a change, but it does not replace the provider’s rules. Where a detail matters to eligibility, funding or the deadline, we link to the primary source and mark uncertainty when the source does not settle the question. Each listing shows the date of its latest recorded source check. That date is evidence of when the source was checked, not a guarantee that the provider has not changed its rules since. Always confirm the live call before applying." },
      { id: "bylines", title: "Bylines and editorial review", structure: "We do not invent journalist names, institutional affiliations or expert credentials. Automated summaries are labelled as such. A named editor is shown only when that person has reviewed the facts, checked the source links and approved the final copy. AI assistance is a production method, not a source and not an editorial credential." },
      { id: "language", title: "Accuracy, language and search", structure: "Our writing is direct, neutral and specific. We distinguish confirmed facts from provider conditions that applicants must verify; we avoid promotional claims, guaranteed outcomes and exaggerated urgency. Titles and page descriptions reflect the actual programme type and the questions applicants ask, but search terms never override source evidence. We do not publish keyword-stuffed copy, fake testimonials or invented acceptance rates." },
      { id: "archives", title: "Closed cycles and programme history", structure: "A closed application cycle may remain available when it has useful historical information or demonstrated search value. It is labelled closed and is not presented as open. A historical URL is redirected to a current page only when both pages represent the same programme; unrelated awards are never merged to capture traffic. Recurring cycles are grouped under one programme identity where the evidence supports that relationship." },
      { id: "corrections", title: "Corrections", structure: `Spotted a mistake or a closed listing? Use “Report a problem” on the listing, or ${contactLine("editorial")}. We check reports within 2 working days, record material corrections and update, label or remove the listing as appropriate.` },
      { id: "sponsorship", title: "Sponsorship and affiliate links", structure: "Sponsored listings carry a “Sponsored” label and must pass the same checks. Sponsorship doesn’t change how a listing is checked or labelled, and doesn’t change how we rank matches." },
      { id: "ads", title: "Advertising", structure: "Ads appear only on public articles and hubs, never inside your account, and never next to warning listings or scam content." },
    ],
    versions: [{ v: "1.2", date: "2026-12-28", summary: "Type-aware, source-led editorial standards", changes: [{ kind: "added", text: "Clarified the distinction between automated summaries and genuine human editorial review." }, { kind: "added", text: "Added standards for attribution, uncertainty, search language, closed-cycle archives and programme identity." }] }, { v: "1.1", date: "2026-10-16", summary: "Check dates, not a daily claim", changes: [{ kind: "changed", text: "Removed the statements that listings are searched and re-checked every day. Listings show the date they were last checked." }, { kind: "changed", text: "Existing listings are re-checked by hand, not on a fixed schedule." }] }, FIRST()],
  },
  {
    slug: "accessibility",
    title: "Accessibility Statement",
    nav: "Accessibility",
    description: "Providia’s accessibility target, known gaps and how to reach us.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "scale", title: "WCAG 2.2 AA is our target", body: "For every screen, in light and dark." },
      { icon: "user", title: "Built for everyday phones", body: "Large tap targets, reduced motion, text sizing." },
      { icon: "alert", title: "Known gaps are listed", body: "We say what isn’t right yet." },
      { icon: "mail", title: "Tell us what’s hard", body: "We reply to every accessibility report." },
    ],
    sections: [
      { id: "target", title: "Our target", structure: "We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA. We test with automated checks on every release, keyboard-only use, screen readers and small phone screens." },
      { id: "features", title: "What we’ve built in", structure: "Reduced motion, adjustable text size, light and dark mode, large tap targets, visible keyboard focus, and meaning that never depends on colour alone." },
      { id: "gaps", title: "Known gaps", structure: "Some PDF documents you upload, and some official pages we link to, may not be accessible; we can’t control those. If something in Providia itself is hard to use, tell us and we’ll fix it." },
      { id: "contact", title: "Contact", structure: `To report an accessibility problem, ${contactLine("support")}. We reply within 5 working days.` },
    ],
    versions: [FIRST()],
  },
  {
    slug: "security",
    title: "Security",
    nav: "Security",
    description: "How Providia protects your account and documents, and how to report a vulnerability.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "lock", title: "Encrypted everywhere", body: "In transit and at rest." },
      { icon: "shield", title: "Passwords by default", body: "Email codes only for sign-up, new devices and resets." },
      { icon: "eye", title: "You see every device", body: "Sign out anywhere from Me › Security." },
      { icon: "mail", title: "Report a vulnerability", body: "We welcome responsible disclosure." },
    ],
    sections: [
      { id: "encryption", title: "Encryption", structure: "All traffic uses HTTPS with HSTS. Data and documents are encrypted at rest by our database and storage provider." },
      { id: "vault", title: "Vault design", structure: "Each person’s documents are stored privately and access rules stop anyone else’s account from reading them. Files are opened by your signed-in account and storage rules block other accounts. Deleting a document gives you a few seconds to undo, then it’s permanently removed." },
      { id: "account", title: "Account security", structure: "Passwords are stored only as a secure hash. Sign-in codes are sent by email only, never by SMS or WhatsApp. You can see and sign out your devices, and we alert you to new sign-ins." },
      { id: "disclosure", title: "Responsible disclosure", structure: `Found a security issue? ${contactLine("security").replace(/^./, (c) => c.toUpperCase())} with details and steps to reproduce. Please don’t access other people’s data or disrupt the service. We’ll acknowledge within 3 working days and won’t take legal action over good-faith research.` },
      { id: "incidents", title: "Incidents", structure: "If a breach puts your data at risk, we’ll notify the Nigeria Data Protection Commission within 72 hours and tell affected users without undue delay, including what happened and what to do." },
    ],
    versions: [FIRST()],
  },
  {
    slug: "refunds",
    title: "Refund & Cancellation Policy",
    nav: "Refund & Cancellation",
    description: "How Providia Plus ends and when you can get a refund.",
    version: "1.2",
    updated: "2026-10-16",
    summary: [
      { icon: "refresh", title: "No automatic renewal", body: "You pay in advance. Nothing renews unless you pay again." },
      { icon: "file", title: "You keep Plus until the end", body: "Of the period you paid for. Nothing is deleted." },
      { icon: "scale", title: "7-day refund on your first payment", body: "If Plus isn’t for you." },
      { icon: "ban", title: "Never a fee to apply", body: "Scholarship applications are always free here." },
    ],
    sections: [
      { id: "cancel", title: "Ending Plus", structure: "Plus does not renew automatically, so you don’t need to cancel to avoid another charge. Plus stays active until the end of the period you’ve paid for, then your account moves to the free plan. Your documents, drafts and applications aren’t deleted." },
      { id: "refunds", title: "Refunds", structure: P(`If you’re not happy with your first Plus payment, ask for a refund within 7 days (${contactLine("billing")}) and we’ll refund it in full through Paystack. The Plus time from that payment ends when the refund is processed.`, "After that, payments aren’t refunded except where we charged you by mistake, the service didn’t work as described, or the law requires it. Refunds go back to the original payment method and usually arrive within 5–10 working days, depending on your bank."), },
      { id: "failed", title: "Failed payments", structure: "Plus does not renew, so there are no renewal payments to fail and there is no grace period. If a payment doesn’t go through, Plus isn’t switched on. You can try again from the Plan page. Plus only starts after Paystack confirms your payment." },
      { id: "changes", title: "Price changes", structure: "A price change doesn’t affect a period you’ve already paid for. The price is always shown before you pay." },
      { id: "referral", title: "Plus earned through referrals", structure: `Plus earned through the referral programme is free, lasts ${PLUS.referralRewardMonths} months and has no cash value, so there’s nothing to refund. If you’re already paying, the free months are added after your paid period.` },
    ],
    versions: [{ v: "1.2", date: "2026-10-16", summary: "Plus is prepaid; no renewal or grace period", changes: [{ kind: "changed", text: "Plus does not renew automatically, so there is nothing to cancel. Removed the cancel in Me › Plan instruction." }, { kind: "removed", text: "Removed the failed renewal retries and the 3-day grace period: Plus does not renew." }, { kind: "changed", text: "Price changes: removed the 30-day notice for subscriptions. A change never affects a period already paid for." }, { kind: "changed", text: "Refunds are made through Paystack and the Plus time from that payment ends when the refund is processed." }] }, { v: "1.1", date: "2026-10-08", summary: "Referral reward is now 3 months", changes: [{ kind: "changed", text: "Plus earned through referrals now lasts 3 months (was 12)." }] }, FIRST()],
  },
  {
    slug: "acceptable-use",
    title: "Acceptable Use Policy",
    nav: "Acceptable Use",
    description: "What you can and can’t do with Providia.",
    version: "1.0",
    updated: EFFECTIVE,
    summary: [
      { icon: "user", title: "Be yourself", body: "Your own account, your own story, your own documents." },
      { icon: "ban", title: "No fake letters", body: "Never sign on a referee’s behalf." },
      { icon: "alert", title: "No scams or spam", body: "Including fake referral sign-ups." },
      { icon: "shield", title: "No misuse of the service", body: "No scraping, probing or bypassing limits." },
    ],
    sections: [
      { id: "honesty", title: "Honest applications", structure: "Don’t impersonate anyone or use someone else’s documents. Don’t forge documents, results, letterheads or signatures. A recommendation letter on an institution’s letterhead must be approved and signed by your referee, who must be entitled to use that letterhead. Review every AI draft before you use it." },
      { id: "scams", title: "Scams and fraud", structure: "Don’t post, promote or share scams, “guaranteed” awards or schemes that charge applicants. Don’t create fake accounts or buy sign-ups to earn referral rewards. We report serious fraud to the authorities." },
      { id: "service", title: "Using the service", structure: "Don’t scrape Providia, overload it, get around usage limits or plan restrictions, or test its security outside our responsible-disclosure process." },
      { id: "enforcement", title: "Enforcement", structure: `Depending on how serious it is, we may warn you, remove content, withdraw rewards, suspend or close your account. You can appeal: ${contactLine("support")}.` },
    ],
    versions: [FIRST()],
  },
];

export function getPolicy(slug: string): Policy {
  const p = POLICIES.find((x) => x.slug === slug);
  if (!p) throw new Error(`Unknown policy: ${slug}`);
  return p;
}

/** What Providia stores on a device, by category. Optional categories only load after consent. */
export const STORAGE_TABLE: Array<{ name: string; type: string; category: string; purpose: string; expires: string }> = [
  { name: "sb-*-auth-token", type: "Cookie / local storage", category: "Strictly necessary", purpose: "Keeps you signed in securely", expires: "Until you sign out, or about 1 week without use" },
  { name: "pv:state:v2", type: "Local storage", category: "Strictly necessary", purpose: "Your settings and recent items on this device, and your cookie choice with its date and policy version", expires: "Until you clear site data" },
  { name: "pv_country", type: "Cookie", category: "Strictly necessary", purpose: "Two-letter country code so we can show local scholarships. Your IP address is never stored", expires: "24 hours" },
  { name: "pv_ref", type: "Cookie", category: "Strictly necessary", purpose: "Remembers the invite link you arrived from, so the friend who invited you gets credit", expires: "30 days" },
  { name: "pv_xid", type: "Cookie", category: "Analytics", purpose: "A random identifier that lets us test wording and layout changes. Only set if you allow analytics; never combined with your account", expires: "180 days" },
  { name: "providia-vault", type: "IndexedDB", category: "Strictly necessary", purpose: "Keeps a copy of documents you open so they load quickly and work offline", expires: "Until you delete them or clear site data" },
  { name: "Set by analytics partner", type: "Cookie", category: "Analytics", purpose: "Counts visits and feature use. Only with your consent", expires: "Up to 13 months" },
  { name: "Set by advertising partners", type: "Cookie", category: "Advertising", purpose: "Shows and measures ads on public articles, personalised only with your consent", expires: "Up to 13 months" },
];
