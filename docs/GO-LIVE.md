# Providia: going live

Audit of the codebase on 26 Sep 2026 (commit after `e9f1783`). Everything below was checked in the code,
not assumed. "Now" = what the app does today. Tick items off as they ship.

## 0. The one big fact

Providia today is a **front end with no backend**. Accounts, profiles, applications, the document Vault,
letters and payments all live in the visitor's browser (`localStorage` / IndexedDB, `src/lib/store.ts`,
`src/services/demo/*`). Nothing syncs between devices and nothing reaches a server. Every item in
sections 1–3 hangs off replacing the demo services (`src/services/index.ts`) with real ones.

## 1. Must have before the first real user

### Business and legal
- [ ] Register the company with the CAC (Corporate Affairs Commission). Needed for payments, the NDPC and contracts.
- [ ] Nigeria Data Protection Act 2023: privacy policy, lawful basis per purpose, a named data-protection contact, a breach process, and NDPC registration if Providia counts as a data controller "of major importance" (likely, given ID documents and minors).
- [ ] Replace the placeholder legal pages (`src/components/web/legal-content.ts`, which contains `PH(…)` placeholders such as "[Company legal name and address]"): Terms, Privacy, Cookies, Acceptable use, Refunds.
- [ ] Age policy: secondary-school students are in scope, so parental consent or an age gate is needed for under-18s.
- [ ] **Letterheads: legal review.** The library reproduces real institutions' names and crests (211 Nigerian institutions). Get written advice on trademark/insignia use and on the forgery risk, plus a takedown process. See "Things to know".
- [ ] Opportunity content: link to and summarise official sources; never copy their text wholesale (copyright). Respect each site's robots.txt and terms.

### Backend (replaces `src/services/demo/*`)
- [ ] Database + auth + file storage. Recommended: Supabase (Postgres, Auth with email codes + Google, Storage), which is already connected.
- [ ] Auth: real email codes (the rules already exist in `AuthService`: 60 s resend, 5/day, 10-min expiry), Google sign-in with a real OAuth client, and server-side password hashing (today it is a SHA-256 in the browser, `store.ts:29`).
- [ ] Data model and migrations: users, profiles, consents (with version log), applications, checklist, letters and versions, referee share links, vault documents, notifications, routines, plans and receipts, letterheads, letterhead requests, opportunities, articles, reports.
- [ ] Vault: private encrypted bucket, signed URLs, virus scan on upload, size and type limits, and a retention/deletion job (the 30-day deletion grace period is already in the UI).
- [ ] Row-level security so a user can only read their own rows; referee links scoped to one letter.
- [ ] Data export ("Download my data") and account deletion must really run server-side.

### Email
- [ ] Transactional email: sign-in codes, referee invites, deadline reminders, receipts. Resend is already connected; verify a sending domain (SPF, DKIM, DMARC). No SMS or WhatsApp, per the product rules.

### Payments (Plus)
- [ ] Today checkout is simulated (`src/app/app/plan/checkout`). Integrate Paystack (or Flutterwave): naira pricing, cards + bank transfer + USSD, webhooks to grant or revoke Plus, receipts, 7.5 % VAT, refund policy, failed-payment retries (`/payment-failed` exists).
- [ ] Server-side Plus check for every Plus feature (letters, letterheads, AI drafts), not just the client flag.

### Opportunities (replaces the fictional `src/data/opportunities.ts`)
- [ ] Opportunities table + an admin editorial queue (draft → verified → published → expired).
- [ ] Daily ingestion pipeline (see section 4). Every listing: official URL, provider, deadline, eligibility, requirements, amount, `lastVerified`, sources.
- [ ] Scam Shield runs on every ingested listing; anything flagged goes to review, never straight to publish.
- [ ] Auto-expire listings after the deadline; "updated" badge when a source page changes.
- [ ] Remove the fictional samples, the "Sample" tags and `DEMO_TODAY` (`src/data/index.ts`) at the same time as the first real batch is published, so the app is never empty.

### AI
- [ ] Replace canned AI (`src/services/demo/ai.ts`) with a real model through a server route: statement interview/draft/refine, letter drafts, "Ask". Keep "AI suggestion" labels, the "you review" rule, per-plan usage limits and cost caps. Never send Vault documents to the model without consent.

### Admin and operations
- [ ] Admin behind staff sign-in with 2FA and roles (today `/admin` is open to anyone, `src/app/admin/layout.tsx`).
- [ ] Audit log for admin actions (letterheads, opportunities, refunds, deletions).
- [ ] Error monitoring (`src/app/error.tsx` only logs to console). Uptime checks and alerts.
- [ ] Backups with a tested restore; separate staging and production databases.
- [ ] Rate limiting and bot protection on auth, AI and upload endpoints.

### Switching off demo mode
- [ ] `NEXT_PUBLIC_DEMO_MODE=0`, then remove the demo banner, `/demo`, demo tools in Me, the admin email-quota toggle, the "Demo: simulate referee" buttons, and the sample letterheads.
- [ ] Turn indexing on: `robots` in `src/app/layout.tsx` is `index: false` everywhere and `robots.ts` disallows all. Add a sitemap and per-page metadata for public opportunity pages.
- [ ] Custom domain (buy it; point it to Vercel), `NEXT_PUBLIC_SITE_URL`, HTTPS, and update the PWA manifest and share links (`providia.app/r/…` is hard-coded in `src/components/letters/model.ts`).

## 2. Decide before launch

- [ ] **Ads.** The public article pages carry ad slots (`src/components/web/AdSlot.tsx`), there is an `/advertise` page, and the cookie banner asks for "analytics" and "ads" consent. The original brief said no ads or tracking. Keep and wire them (and honour the consent), or remove them.
- [ ] **Analytics.** Same decision; if yes, use a privacy-friendly tool and gate it on consent.
- [ ] Plus pricing in naira, and what exactly is free vs Plus.
- [ ] Which countries at launch (Nigeria first is the obvious choice).

## 3. Should have soon after launch

- [ ] Real web push (VAPID keys, a push service; today notifications are in-app only, `me/notifications/page.tsx:94`).
- [ ] Referee verification by university email domain before a letterhead is applied; QR code + reference number on letters; digital signature on the referee link.
- [ ] Support inbox and help centre content; status page.
- [ ] Accessibility audit on real phones; performance on low-end Android and slow networks.
- [ ] Security review / penetration test before storing ID documents at scale.

## 4. Daily opportunity updates: how it should work

A reliable daily feed can't depend on one chat session being open. Build it into the product:

1. **Scheduler:** a Vercel Cron job (daily, e.g. 05:00 WAT) calls a protected ingestion route.
2. **Sources:** a list of official sources kept in the database (funders' pages, university and government portals, embassies), plus discovery searches for new ones.
3. **Fetch and extract:** a scraping API (Firecrawl is connected; it needs a paid plan) fetches pages, and an AI model extracts the structured `Opportunity` fields, citing where each field came from.
4. **Checks:** de-duplicate, Scam Shield signals, deadline in the future, official domain matches the provider, diff against the previous version.
5. **Human review:** new or changed listings land in the admin queue. An editor approves before anything is published or marked "Verified".
6. **Upkeep:** expire past deadlines, re-check live listings weekly, alert on broken official links.

A scheduled Claude session (a Routine) can do the research and fill the review queue each day, but the cron pipeline and the human approval step are what keep it dependable.

## 5. Things to know

- **Letterheads carry the most risk and the most value.** Real crests on letters generated for students can be misused to forge letters. Referee verification (university email domain), a QR verification code and a takedown process protect both the students and Providia. Get legal advice before promoting the feature.
- **Firecrawl is out of credits.** Daily scraping and the letterhead gaps both need a paid plan.
- **Running costs** to budget for: database/storage, Vercel Pro, email, scraping, AI tokens, payment fees, domain, monitoring.
- **Content accuracy is the product.** A wrong deadline or a scam listing marked "Verified" costs students real opportunities. Keep the "check the official page" rule and the human review step.
