# Providia: Product Spec

> **Reconstructed from the Providia design canvas (the original PRODUCT-SPEC.md was not in the repo).**
>
> - Sources: the 35 boards in `design/canvas/*.dc.html` (plain text in `design/canvas-text/`), the designer's self-critique notes (`design/canvas-text/_notes.txt`, cited as n1–n31), `docs/AGENT-BRIEF.md` and `docs/PRODUCT-RULES.md`.
> - Where the canvas names real programmes or organisations, this spec uses the fictional stand-ins from `src/data/opportunities.ts`.
> - If the canvas and this document disagree, the canvas wins.

## Contents

1. [Product](#1--product)
2. [Foundations](#2--foundations)
3. [Screens and flows](#3--screens-and-flows)
4. [Sample data](#4--sample-data)
5. [Placeholders and open items](#5--placeholders-and-open-items)

---

## 1 · Product

**Providia is an AI scholarship platform for students.** The tagline is "Scholarships that fit you. Help to win them." It:
- finds opportunities a student actually qualifies for, local first, then Africa, then global
- keeps their documents in an encrypted Vault
- helps them write applications in their own voice
- reminds them quietly before deadlines

It is **free to start**, never asks for application fees, and is **built for Nigeria first**.

It is a mobile-first PWA with a desktop layout. The public web (landing, articles, country hubs, Scam Shield checker, policies) is ad-supported with reserved placeholders. The logged-in app (`/app/*`) has no ads.

### Who it's for
- **Primary persona: Chidera Nwosu.** Nigeria · Electrical & Electronic Engineering · 400 level · CGPA 4.21 / 5.0. She is the sample persona used throughout the canvas and at `/demo?seed=chidera`.
- Secondary-school leavers, undergraduates and postgraduates, starting with Nigeria, Ghana, Kenya, South Africa and India, and applying to local, African and global awards.
- Under-18s, who get a simplified, guardian-approved account (board 12).

### Four promises (landing story)
| # | Scene | Promise |
| --- | --- | --- |
| 01 | Find | "Every day we read hundreds of scholarship pages so you don't have to. Local first, then Africa, then global." |
| 02 | Match | "A match score you can check." Every score shows its reasons (level, course, results, country) and what's missing. |
| 03 | Apply with AI | "Your story, drafted in your voice." The AI asks three questions, then drafts. Nothing is ever submitted for you. |
| 04 | Get reminded | "Deadlines, handled quietly." Routines, in-app and push, with quiet hours. Never SMS. |

### Non-negotiables
These come from `docs/PRODUCT-RULES.md` and the self-critique notes.
1. **Email-only codes.** There is no SMS or WhatsApp for any purpose. The **password is the default login**. Codes are only for sign-up, new devices and forgotten passwords, because they burn email quota (n14). Resend has a 60s cooldown and a cap of 5 per day (n11).
2. **The phone is required but never verified.** It is never used to log in. It shows a "Not verified" chip and a "Why we ask" sheet (2.8).
3. **Country auto-detect.** The country comes from the IP header, is used once and is never stored. It shows as a "We detected X · Change" chip, with a manual sheet when detection fails (2.6, n9).
4. **Ads only where people read.** They appear on public articles, hubs and category pages. There are never ads in the app, sign-up, consent flows, forms, or next to Warning or scam content (board 15).
5. **Unbundled consent.** The cookie layer (the device) and the account layer (the person) are separate. Reject all and Accept all are identical secondary buttons. Nothing optional runs before a choice is made. Every change is logged (Consent State Map).
6. **Scam Shield.** Warning listings lead with plain reasons and have **no Apply button**. The checker shows which of the 6 signs matched and says "Automated checks can be wrong". Red is only for Warning (n21).
7. **Honest AI authorship.**
   - The AI asks 3 questions first, and there is a "You review before submitting" cue.
   - "Use this draft" only saves. Submission happens on the official portal, and the user confirms it (n22).
   - Letters are drafts for the referee, with a "Don't sign on their behalf" warning (n23).
   - Articles say "Researched with AI assistance and reviewed by [Editor name]" (n5).
8. **No invented trust.** "Trusted by 10,000 students" was removed. Trust is shown through verifiable practices: sources, named editors and no fees (n3). Prices stay `[PRICE]` until set (n28).
9. **Requirements Matrix.**
   - The origin country and level decide the onboarding questions. The destination decides application-time requirements.
   - `verify` items show "Check the official page".
   - The raw CGPA is stored with its scale and is never converted as fact (n16).
10. **Voice.** Calm, specific and blame-free. One primary action per screen, in the bottom third on mobile.

---

## 2 · Foundations

| Board | Summary | Detail |
| --- | --- | --- |
| Design System | "Calm, clear, one green." Providia Green `#0A7A5A` (dark `#3CD6A3`), warm neutrals, Inter, 4-pt spacing, radii 12/16/22/28, glass nav, five list states | `design/design-system.md` |
| Motion System | "Quick to respond, calm to settle." Tokens 100–900ms, spring 380/32, 2.5s cold open, reduced-motion map | `design/motion-system.md` |
| Consent State Map | 10 states × 7 purposes, plus the always, documents and channels rules | `design/consent-state-map.md` |
| Requirements Matrix | 11 origins × UG/PG × 8 columns, 46 sources, corrections, still-to-verify | `design/requirements-matrix.md`, `design/requirements-matrix.json` |
| Checklists | Legal pages, system pages, launch checklist | `design/launch-checklists.md` |

### Canvas map

| Canvas page | Boards |
| --- | --- |
| Foundations | Requirements Matrix · Design System · Motion System · Consent State Map · Legal, System & Launch checklists |
| Prototype | Clickable prototype (`Main`) |
| Landing & public web | 1 Landing (desktop) · 8 Article (desktop, mobile) · 15 Public site structure · 16 Legal page template · 17 Error & system pages |
| Sign up & log in | 2 Sign up · 2 Google path & linking · 3 Email verification · 3 The code email · 3B Email-quota states · 4 Log in |
| Onboarding | 5 Onboarding (Nigeria, undergraduate) · 5 CGPA calculator · 12 Age & minors |
| App | 6 Dashboard, Quick Panel, Routines · 6 Secure Vault · 7 Opportunities feed · 9 Scam Shield · 10 Application workspace · 10B Recommendation letter builder · 13 Reminders & help |
| Account, privacy & pay | 11 Cookie consent · 11 Privacy dashboard · 18 Security & account · 14 Pricing & payments · 19 Feedback loop |
| Admin | 20 Admin overview · 20 Admin content, trust & privacy |

---

## 3 · Screens and flows

### 3.0 Prototype (Main board, n2)

- Press Play. The cold open runs, then the landing page.
- **Path A:** Get started → Continue with Google → Finish profile → onboarding (3 steps) → Home.
- **Path B:** Get started → Continue with email → tap "Fix it" on the email typo → Create account → Paste code → onboarding → Home.
- **Then:** tap a match → article → Start application → Improve my statement → send → Use this draft.
- **Also:** Ask (Quick Panel), the bottom nav, Me › Dark mode.

All scholarships, amounts and dates are sample data.

### 3.1 Landing (board 1, n3)
- **Hero:** "Scholarships that fit you. Help to win them." It has one primary button (Get started) plus Log in, with "No card needed · We never ask for application fees" underneath.
  - v1 had 3 CTAs. Browsing now lives in the nav.
- **Cold open:** logo draw → wordmark → light sweep. It lasts 2.5s, runs once per device and can be skipped.
- **Scroll story:** four scenes (Find, Match, Apply with AI, Get reminded).
  - Each scene is 700px, pinned for 60% of its height.
  - It is not pinned on mobile or with reduced motion.
  - Parallax: the back phone moves at 0.85× and the front at 1.1×.
- **Trust strip:** "Every listing sourced and dated · Articles reviewed by a named editor · Never asks for fees · Encrypted document vault".
- **Safety block:** "Real scholarships never ask you to pay. Neither do we." It explains the three trust levels:
  - **Verified by Providia:** "We checked the official source and the date."
  - **Unverified:** "We couldn't confirm it yet. Check the official page yourself."
  - **Warning:** "Asks for fees or bank details, guarantees a win, or can't be found anywhere reputable. A person reviews every one."
- **Browse by country:** Nigeria, Ghana, Kenya, South Africa, India, United Kingdom, United States, Canada, Germany, Australia, China.
- **Footer:** Product · Company · Legal. **Cookie settings** is always the last item (n6).

### 3.2 Sign up (boards 2, n9, n10)
| State | Name | Key content |
| --- | --- | --- |
| 2.1 | Country detected first | "Finding your country…". The IP is looked up once and not stored. |
| 2.2 | Google or email, equal weight | "We detected Nigeria · Change" chip; Continue with Google / Continue with email; Log in link |
| 2.3 | Email path: details | Full name, email (typo fix: "Did you mean gmail.com? Fix it"), phone with +234 and "Not verified", password strength |
| 2.4 | Email path: level, age, consent | Education level; "I am 18 or older"; Terms + Privacy (required); **optional choices collapsed and off**: personalise matches, let AI read my profile, anonymised improvement data, deadline reminders |
| 2.5 | Friendly validation | Disposable inbox, phone format ("10 digits after +234, like 803 555 0142"), weak password ("Try 3–4 random words"), missing consent |
| 2.6 | Detection failed / VPN | "Where are you studying from?" Searchable country list with dialling codes |
| 2.7 | Finish your profile (Google) | Name and email locked, with a grey fill, a lock icon and "Verified by Google. No code needed." Then phone, country, level, 18+ |
| 2.8 | "Why we ask" sheet | Phone reasons: support contact and recovery. It never sends SMS or WhatsApp, and it is never used to log in. |
| 2.9 | Account linking | "We found your account." Confirm the Providia password once, show whose account it is, and offer "Not me". |
| 2.10 | Add a password later | Optional. Offered from Security or after a Google outage, **never mid-flow**. |

The email path is split into 2 short screens (details, then checks), so the button is always one thumb-scroll away (n9). The states covered are detecting, typo, disposable email, phone format, weak password, missing consent and VPN.

### 3.3 Email verification and the code email (boards 3, 3B, n11–n13)
| State | Name | Key content |
| --- | --- | --- |
| 3.1 | Enter code | 6 boxes that auto-advance. Paste works into any box. `autocomplete="one-time-code"`, numeric input. "Code expires in 9:41 · Resend in 0:48". A quiet row of mail-app buttons (Gmail · Outlook · Mail app). "Paste code" is the only big button. |
| 3.2 | Wrong code | "That code didn't match. Check the digits and try again. 3 tries left." |
| 3.3 | Expired | "This code expired after 10 minutes. That's normal." · Send a new code |
| 3.4 | Too many attempts | New codes paused for 15 minutes (countdown) · Continue with Google instead |
| 3.5 | Not delivered | Check Spam/Promotions · Is this the right email? · Wait a minute · "You can request 3 more codes today." |
| 3.6 | Success | "Email verified. Welcome to Providia, Chidera." · Set up my profile |
| 3.7 | The code email | Welcome and verification in one email. The code is in the subject ("481 203 is your Providia code") and the preheader. No images, one link, no tracking, under 20 KB. Dark-client grey `#A3AEA8`. "Providia will never ask you to share this code." |
| 3B.1 | Slow delivery | "Your code is on its way." Updates automatically · Continue with Google |
| 3B.2 | Daily cap reached | "We're sending a lot of codes right now." Password and Google are offered first. "Notify me" uses push, not email. |
| 3B.3 | Queued code | "You're in the queue." Estimated send time; sign-up details saved; browse meanwhile |

Resend has a 60s cooldown and a cap of 5 per day. Only the latest code works.

### 3.4 Log in (board 4, n14)
| State | Name | Key content |
| --- | --- | --- |
| 4.1 | Email first + Google | "Your phone number can't be used to log in." Google-only accounts skip straight to one-tap Google. |
| 4.2 | Password (default) | "Stay signed in on this device", on by default, with "Turn off on shared phones". "Email me a code instead" is the text option. |
| 4.3 | New device | Code sent to email; "Never share this code." |
| 4.4 | Forgot → new password | "Log out of all other devices" (recommended) |
| 4.5 | Passkey / biometric | "Unlock with passkey" · Use password instead |

### 3.5 Onboarding, CGPA, Age (boards 5, 12, n15–n17)
Onboarding is matrix-driven. The country and level pick one row of `design/requirements-matrix.json`, and `src/data/matrix.ts` → `onboardingPlan()` turns it into questions, one per screen. For example, Ghana swaps JAMB for the WASSCE index, and India asks for Class 12 % and CUET.

| State | Name | Key content |
| --- | --- | --- |
| 5.1 | Country-driven plan | "Let's build your profile." Nigeria UG: Education level (10 sec) → JAMB score (20 sec) → WAEC / NECO (upload or type) → Current CGPA (type or calculate) → Student ID (optional now). "About 3 minutes." |
| 5.2 | One question per screen | Level: finished secondary school · undergraduate · postgraduate |
| 5.3 | Type it, no upload needed | JAMB score / 400, year, optional registration number |
| 5.4 | Consent card before first upload | What · Why · Where ([REGION]) · Who sees it · How long. One **unticked** checkbox, shown once. |
| 5.5 | Camera scan + auto-crop | "Looks clear. We read 6 subjects." |
| 5.6 | Confirm what we read | Low-confidence grades are amber ("Chemistry was hard to read"). Nothing is auto-saved without a check. |
| 5.7 | CGPA (manual) | 5.0 / 4.0 scale switch; class hint ("Second Class Upper (3.50–4.49)"); "Not sure? Calculate it" |
| 5.8 | Upload options + finish later | Scan · Gallery · PDF · "No copy? Enter grades manually" |
| 5.9 | Profile strength + checklist | 72% ring. "You already match 14 scholarships." · See my matches |
| 5.10 | CGPA calculator grid | Course · units · grade (a big tap target that opens a picker). A live CGPA pill in the thumb zone. |
| 5.11 | Semesters | Add or duplicate a semester; per-level GPA |
| 5.12 | Result + scale switch | 4.21 / 5.0 → "3.37 on a 4.0 scale", labelled **a guide**. "We keep your CGPA and its scale exactly as your school reports them." |
| 12.1 | Date of birth or 18+ | An "I'd rather just confirm I'm 18 or older" shortcut. The date of birth is only needed for age-limited awards. |
| 12.2 | Under-18 simplified | No personalised ads ever; guardian approval; minimal data; no uploads until approved |
| 12.3 | Guardian consent | An **email link only**, never SMS. The student can browse while waiting. |

Rules:
- Typed values come first. Uploads are optional, compressed on the device to about 300 KB, and resume in the background (n15).
- Where the guardian step is legally required varies by country, and needs legal review (n17).
- The matrix lists NG UG as WAEC/NECO → JAMB → CGPA → ID, but board 5.1 shows JAMB before WAEC. The implementation follows 5.1.

### 3.6 Home, Quick Panel, Routines (board 6, n18)
| State | Name | Key content |
| --- | --- | --- |
| 6.1 / 6.2 | Home, light and dark | "Thursday, 24 September · Good morning, Chidera". Two widgets: profile ring 72% and next deadline "6 days" (amber, factual, no pulsing). One **Next best action** ("Ask a lecturer for your recommendation letter · Start"). Best matches (Local / International), Continue your application (80% ready), Smart suggestions. |
| 6.3 | Quick Panel | Pull down or tap Ask. Search, Routines, Quiet hours, Reminders, Check a link; upcoming deadlines; "Routine on: …" |
| 6.4 | Loading | Skeletons that match the layout |
| 6.5 | Routines | IF/THEN automations: deadline in 7 days → remind at 7 pm and open the draft; new 90%+ match → once a day, never at night; missing document → Saturday morning nudge |

The Ask pill sits above the nav with 112px clearance. For a new user, the matches section is empty and says "Finish 2 profile items to see matches", with one button.

### 3.7 Vault (board 6, n19)
| State | Name | Key content |
| --- | --- | --- |
| 6.6 | Vault | "Your documents, encrypted and private." A missing "Passport data page" row is amber and says why it's needed next. |
| 6.7 | Document detail | "Used in 1 application · Delta Futures Engineering · 22 Sep" · Download · Delete |
| 6.8 | Delete with undo | Deleted immediately, with a 10s Undo toast ("deleted from your Vault and 1 draft"). The hard delete runs after the window and is logged. |

### 3.8 Opportunities feed (board 7, n20)
| State | Name | Key content |
| --- | --- | --- |
| 7.1 | Feed, local first | Search; Local to you · Africa · Global; filter chips; "12 open in Nigeria · sorted by match" |
| 7.2 | Filters sheet | Level, Field (Engineering, Medicine, Law, Business, Any), Funding (Full, Partial, Stipend, Travel), Deadline. A live count in the button: "Show 12 scholarships". |
| 7.3 | Empty | "No matches with these filters." Says why, then offers "Show any deadline". |
| 7.4 | Offline (PWA cache) | "You're offline. Showing your 3 saved scholarships. Deadlines still count down." |

- **Cards** show only the headline, 2 lines, deadline, match % and trust.
- The article explains **"Why 94%"**: level ✓, course ✓, CGPA ✓, country ✓.
- **"Updated"** appears when the requirements or deadline change after the user saved it.
- **"New"** marks recently added listings.

### 3.9 Article: public and in-app (board 8, n4, n5)
- **Above the fold:**
  - Breadcrumb, trust badge, kicker ("Nigeria · Undergraduate"), "Updated" date, H1 and dek.
  - Byline: "[Editor name] · Scholarships Editor — Researched with AI assistance and reviewed by [Editor name] · Reviewed 22 Sep 2026 · 6 min read".
  - **"Last verified" next to "Official source"**.
- **Providia Insight:**
  - Logged out, it lists the needs ("Log in to see which you already have").
  - Logged in (in-app), it maps them to the Vault ("You already have 3 of 4 documents").
  - It also carries a common mistake and a typical timeline.
- **Sections:** Who it's for · What you get · pull quote · Requirements · How to apply · Timeline · Tips from past applicants · the "not affiliated, never charge to apply" line · Report an error · Report a scam · Related.
- **Desktop sidebar:** a sticky CTA card first ("Closes 30 Sep · 6 days left · Start application"), then the TOC, then a 600px ad slot.
- **Ads:**
  - Mobile has one reserved 250px slot after "Who it's for", plus Auto Ads capped to one more.
  - Desktop has one in-article 280px slot.
  - None above the H1, inside Insight or How to apply, or in the logged-in app.

### 3.10 Scam Shield (board 9, n21)
| State | Name | Key content |
| --- | --- | --- |
| 9.1 | Warning listing | "Warning: likely scam. We found 3 red flags. A person on our team is reviewing it." Plain reasons. Our rule is shown in calm green. **No Apply**, only "Hide this listing". |
| 9.2 | Check this scholarship | Paste a link or message, or a screenshot · Check it |
| 9.3 | Check result | "This looks like a scam. 4 of our 6 warning signs matched." The 6 signs, with matched ones marked. "Automated checks can be wrong…" · Report it · Done |
| 9.4 | Report a scam | Reasons; optional text; "I already paid money" → what to do next, including contacting the bank quickly |

The six signs are: asks for payment, urgent deadline pressure, asks for bank details, guarantees a win, no contact information, and not listed elsewhere (`src/data/scam-signals.ts`). Auto-flags feed a human review queue (Admin › Trust & safety). Warnings trigger the warning triple-pulse haptic.

### 3.11 Application workspace and letters (boards 10, 10B, n22, n23)
| State | Name | Key content |
| --- | --- | --- |
| 10.1 | Applications | "2 in progress · 1 submitted", with a readiness ring on each |
| 10.2 | Requirements vs Vault | "You're 80% ready. One letter left. Most referees need about 5 days." Each requirement is mapped to a Vault item. Submission tracker: Saved → Documents ready → **Submitted on official portal · you confirm** → Decision (~6 weeks). "Open official portal to submit". |
| 10.3 | AI asks first | Question 2 of 3, with suggestion chips. "The AI works only from what you tell it and the profile fields you allowed." |
| 10.4 | Draft + refine | "412 / 500 words". An amber "You review before submitting" cue. Refine: Shorter · Warmer · More formal · Stronger opening · Regenerate. **Use this draft** only saves. |
| 10.5 | Submitted + CSAT | "Marked as submitted. Good luck, Chidera." A 1–5 ease rating. |
| 10B.1 | Pick a template | Academic · Leadership · Employer/internship. "The letter is theirs; we just make it easier to write." |
| 10B.2 | One question at a time | 3 of 6, with chips. Answers are reused across letters. |
| 10B.3 | Draft + ethics cue | "Your referee must review and personally approve this letter. Don't sign on their behalf." |
| 10B.4 | Share link | Private link; **expires in 14 days**; revocable; status: not opened, opened or signed. The signature is only on the referee's link. |
| 10B.5 | Version history | AI draft → referee signed draft → current, with Restore |

The AI reads only the fields and files the user picked (consent: "Let AI read my profile").

### 3.12 Reminders and help (board 13, n24)
| State | Name | Key content |
| --- | --- | --- |
| 13.1 | Notification centre | Deadline, match and nudge items |
| 13.2 | Channels + quiet hours | In-app (always on) · Push on this device · Weekly email digest (**off**, opt-in, max 1 per week) · Quiet hours 10 pm–7 am. "We never send SMS or WhatsApp." |
| 13.3 | Help centre | Popular: I didn't get my code · Is this scholarship real? · How does AI drafting work? · Deleting my data |
| 13.4 | Contextual help bubble | On confusing fields, e.g. "Where do I find this?" for CGPA and the JAMB registration number |

Per-type control lives in Routines, not in a 20-switch grid.

### 3.13 Cookies and privacy (board 11, n25, n26)
| State | Name | Key content |
| --- | --- | --- |
| 11.1 | First layer (outside EEA/UK/CH) | A bottom card. **Reject all · Accept all · Manage choices**, all with equal weight. "Nothing optional runs until you choose." |
| 11.2 | Preference Centre | Strictly necessary (always on) · Analytics · Personalisation · Advertising · Marketing messages (push, never SMS) |
| 11.3 | TCF variant (EEA/UK/CH) | Names the partner count (142), lists purposes, "Google-certified CMP · IAB TCF v2.2" |
| 11.4 | Legitimate interest + vendors | An **Object** button per purpose, plus Object to all |
| 11.5 | Privacy & Data | Live consent toggles with "On since…"; consent history; documents and where they were used; download; storage and transfers; complaint; delete |
| 11.6 | Consent history | Each change with its timestamp and policy version |
| 11.7 | Download my data | Everything (JSON + files) or profile only. The link works for 48h, and only after login. |
| 11.8 | Delete account | 30-day grace period, download prompt, type DELETE. Payment receipts are kept, as tax law requires. |
| 11.9 | Complaint tracker + transfers | ID, owner, due date; NDPA 2023 transfers; regulator escalation (NDPC) |

### 3.14 Security (board 18, n27)
| State | Name | Key content |
| --- | --- | --- |
| 18.1 | Devices | Friendly names ("Tecno Spark 20 · Chrome · Owerri · active now"); log out everywhere else; passkeys; app lock |
| 18.2 | Login alert | In-app first. Email only if the alert is unseen after 1 hour. "This was me" / "Secure account". |
| 18.3 | Change email | Code sent to the new address; the old address gets a notice |
| 18.4 | Connected accounts | Warns you to add a password before unlinking Google |
| 18.5 | Blocked attempt | "Someone tried to request codes for your email 12 times… Your account is safe." |

Bot protection is invisible (e.g. Turnstile), with no puzzles unless the risk is high.

### 3.15 Pricing and payments (board 14, n28)
| State | Name | Key content |
| --- | --- | --- |
| 14.1 | Pricing | Free (₦0: all matches and articles, Vault up to 10 docs, 3 AI drafts a month, Scam Shield) vs **Providia Plus** (₦[PRICE]/month: unlimited drafts, letter builder, unlimited Vault, priority Routines). The currency comes from the detected country. |
| 14.2 | Checkout | Card · Bank transfer · Mobile money / USSD. Handled by [PAYMENT PROVIDER]; Providia never sees card numbers. |
| 14.3 | Receipt | PV-2026-000412 |
| 14.4 | Manage plan | Change method, receipts, switch to yearly, cancel |
| 14.5 | Cancel without tricks | One screen with an optional reason. Access continues until the end date, and nothing is deleted. |
| 14.6 | Calm upsell | The free alternative (a checklist to send your referee) is always offered. The upsell appears only when tapped, never as a pop-up. |
| 17.9 | Payment failed | "You haven't been charged." |

In the demo, payments are simulated.

### 3.16 Feedback (board 19, n29)
| State | Name | Key content |
| --- | --- | --- |
| 19.1 | Thumbs + one line | The comment is optional |
| 19.2 | NPS | Only after a submitted application, at most once every 90 days |
| 19.3 | What's new | Version chip + date + one sentence of user benefit |
| 19.4 | Support + status | "Support will never ask for your password, code or payment details." |

### 3.17 Public site structure, legal and system pages (boards 15–17, n6–n8)
- **Routes:**
  - Home `/`, country hubs `/scholarships/[country]`, categories, articles `/s/[slug]`, editors, search and tags, `/check`.
  - Legal and policy pages, company pages, the app `/app/*` (no ads), and system pages.
- **Country hubs** carry the matrix-backed "What you'll usually need" block (`USUALLY_NEED`) and a human intro, plus a 90px ad slot.
- **Disclosures:**
  - "Sponsored" is an amber text label, never the green shield.
  - Affiliate links carry a plain explanation.
- **SEO:** HTTPS, server-rendered pages, a sitemap, article structured data (dates, author, reviewedBy), and canonical URLs per hub. The demo build is `noindex`.
- **Legal template** (board 16): a summary card first, a sticky TOC, the "Our terms changed" banner, version history with Compare, and a live cookie table. Copy is bracketed for counsel.
- **System pages:** 17.1–17.9 are listed in `design/launch-checklists.md`. The "may have closed" 404 uses `closed-sample-award-2026` in the demo.

### 3.18 Admin (board 20, n30, n31)
- **Overview:**
  - 6 KPIs: sign-ups, verified, active 7d, paid, free, visit → sign-up.
  - One alert banner (e.g. email quota at 91%).
  - Sign-ups by method as stacked daily bars with a table view, users by country, the funnel, education level and plan, under-18 and guardian approval.
  - Email and sign-in health: a quota ring with 70/90% alert timestamps, bounce and complaint rates.
  - Data quality and insights.
- **Content:**
  - An editorial queue with a **4-gate checklist**: sources verified, facts checked, Insight added, editor named. Publish is disabled until every gate is done.
  - Top content table.
- **Trust & safety:** a separate queue with signals and a 24h SLA. Warnings are reviewed; "Deadline changed on source" leads to re-verify.
- **Privacy ops:**
  - Consent analytics (accept rates; Reject and Accept prominence A/B-locked).
  - Data-subject requests show **deadlines**.
  - Complaints.
  - A breach register with a neutral 72-hour clock that starts only when an incident is logged, a drill mode, and templates.

All numbers are sample data.

---

## 4 · Sample data

All content in `src/data/` is **fictional**:
- Organisations, programmes, amounts, people and URLs are invented.
- Providers end in "(fictional)", and official URLs are on `example.org` subdomains.
- Every record renders a "Sample" tag. Demo "today" is **Thursday 24 September 2026**.

### 4.1 Opportunities (24)

| Group | Count |
| --- | --- |
| Total | 24 |
| Nigeria (local for the persona) | 9, including 1 already closed |
| Rest of Africa (GH, KE, ZA, RW) | 4 |
| Global (GB ×2, DE, CA, US, AU, CN, online) | 8 |
| Scam-pattern **warnings** (host unknown) | 3 |
| Trust: verified / unverified / warning | 18 / 3 / 3 |
| Levels (listings can span levels) | Secondary 4 · Undergraduate 15 · Postgraduate 10. Excluding warnings: 3 · 12 · 8. One is secondary-only (Iroko). |
| Full editorial articles | 6 |

Deadlines run from 26 Sep 2026 to 28 Feb 2027, plus one that closed on 10 Sep 2026 for the "may have closed" state. Canvas stand-ins:

| Canvas shows | Demo uses |
| --- | --- |
| A real Nigerian state's STEM bursary | Crestfield State Bursary for STEM Students (`crestfield-state-stem-bursary`) |
| UK government master's award | Albion Global Master's Award 2027/28 (`albion-global-masters-2027`) |
| German development-related postgraduate courses | Rhine Development Postgraduate Scholarship (`rhine-development-postgraduate-scholarship`) |
| State tech bursary with a changed deadline | Harbourline Tech Bursary (`harbourline-tech-bursary`, Unverified: "Deadline changed on source") |
| An intergovernmental UK master's scheme | Meridian Master's Fellowship (`meridian-masters-fellowship`) |
| "Global Excellence Scholarship 2026" message (9.2) | `global-excellence-scholarship-2026` (Warning, user-reported) |

| # | Slug | Title | Host | Level | Funding | Trust | Deadline | Article |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `delta-futures-engineering-2026` | Delta Futures Engineering Scholarship 2026 | NG | UG | Full tuition + ₦350,000 yearly stipend | verified · new | 30 Sep 2026 | Yes |
| 2 | `crestfield-state-stem-bursary` | Crestfield State Bursary for STEM Students | NG | UG | One-off bursary of ₦150,000 | verified | 12 Oct 2026 | Yes |
| 3 | `southeast-undergraduate-merit-award` | Southeast Undergraduate Merit Award 2026 | NG | UG | ₦250,000 a year, renewable | verified · new | 30 Oct 2026 |  |
| 4 | `harbourline-tech-bursary` | Harbourline Tech Bursary 2026 | NG | UG | ₦200,000 towards fees | unverified · updated | 5 Oct 2026 |  |
| 5 | `iroko-secondary-leavers-scholarship-2026` | Iroko Secondary Leavers Scholarship 2026 | NG | Sec | ₦200,000 a year for 2 years + a laptop | verified · new | 15 Nov 2026 | Yes |
| 6 | `lumen-medical-students-bursary` | Lumen Medical Students Bursary 2026 | NG | UG | ₦300,000 one-off, for clinical-year costs | verified | 24 Oct 2026 |  |
| 7 | `justitia-law-undergraduate-award` | Justitia Law Undergraduate Award 2026 | NG | UG | ₦400,000 towards tuition + 6-week chambers placement | verified | 5 Dec 2026 |  |
| 8 | `cowrie-business-leaders-scholarship` | Cowrie Business Leaders Scholarship 2027 | NG | PG | 50% of tuition, up to ₦4,000,000 | verified | 15 Jan 2027 |  |
| 9 | `closed-sample-award-2026` | Kestrel Bridge Undergraduate Award 2026 | NG | UG | ₦180,000 one-off | verified | 10 Sep 2026 |  |
| 10 | `west-africa-women-in-tech-fellowship` | West Africa Women in Tech Fellowship | GH | UG | GH₵4,500 monthly stipend for 9 months + mentorship | verified · updated | 17 Oct 2026 | Yes |
| 11 | `savanna-data-science-scholarship` | Savanna Data Science Scholarship 2027 | KE | UG | Full tuition + KSh 15,000 monthly allowance | verified | 10 Nov 2026 |  |
| 12 | `fynbos-engineering-bursary` | Fynbos Engineering Bursary 2027 | ZA | UG | Tuition, residence and books (up to R140,000 a year) | verified | 31 Oct 2026 |  |
| 13 | `kivu-lakeside-public-health-masters` | Kivu Lakeside Public Health Master’s Scholarship | RW | PG | Full fees + US$600 monthly allowance | unverified | 31 Jan 2027 |  |
| 14 | `albion-global-masters-2027` | Albion Global Master’s Award 2027/28 | GB | PG | Full tuition + £1,450 monthly living allowance + travel | verified | 4 Nov 2026 | Yes |
| 15 | `meridian-masters-fellowship` | Meridian Master’s Fellowship 2027 | GB | PG | Full fees + £1,350 monthly stipend + flights | verified · new | 10 Dec 2026 |  |
| 16 | `rhine-development-postgraduate-scholarship` | Rhine Development Postgraduate Scholarship 2027 | DE | PG | €1,050 monthly + tuition, insurance and travel | verified | 20 Nov 2026 | Yes |
| 17 | `maple-crest-international-entrance-scholarship` | Maple Crest International Entrance Scholarship | CA | Sec, UG | Up to CA$20,000 a year, renewable for 4 years | verified | 20 Jan 2027 |  |
| 18 | `lanternbrook-global-scholars-fund` | Lanternbrook Global Scholars Fund | US | PG | Up to US$30,000 a year towards tuition | verified | 15 Dec 2026 |  |
| 19 | `wattle-coast-research-masters-award` | Wattle Coast Research Master’s Award | AU | PG | Tuition + AU$32,000 yearly stipend for 2 years | verified | 28 Feb 2027 |  |
| 20 | `jade-river-postgraduate-scholarship` | Jade River University Postgraduate Scholarship | CN | PG | Tuition, housing + CN¥3,000 monthly stipend | verified | 15 Feb 2027 |  |
| 21 | `brightwell-online-certificate-grant` | Brightwell Online Certificate Grant | XX | Sec, UG | Full course fee waived | unverified | 26 Sep 2026 |  |
| 22 | `guaranteed-canada-study-grant` | “Guaranteed” Canada Study Grant — Apply in 24h | XX | UG, PG | Claims full funding | warning (asks-payment, guarantees-win, not-listed-elsewhere) | 25 Sep 2026 |  |
| 23 | `global-excellence-scholarship-2026` | “Global Excellence Scholarship 2026” — reported message | XX | Sec, UG, PG | Claims a full scholarship | warning (asks-payment, urgent-pressure, asks-bank-details, guarantees-win) | 25 Sep 2026 |  |
| 24 | `fast-track-scholarship-chat-only` | “Fast-Track Scholarship” — chat only, pay to unlock form | XX | UG | Claims full funding | warning (no-contact-info, urgent-pressure, asks-payment) | 27 Sep 2026 |  |

**Warnings.** None of the three has requirements or an official URL, and none is shown with an Apply button:
- **Guaranteed Canada Study Grant:** asks for payment, guarantees a win, not listed elsewhere.
- **Global Excellence Scholarship:** asks for payment, urgent pressure, asks for bank details, guarantees a win. These are 4 of the 6 signs, matching board 9.3.
- **Fast-Track Scholarship:** chat-only; no contact information, urgent pressure, asks for payment.

**Requirements** map to Vault document keys in `src/data/doc-types.ts`. Anything the matrix marks verify has `status: "verify"`, for example English-test exemptions, referee counts, GS statements, and whether an admission letter is needed. The UI shows those as "Check the official page". Minimum CGPAs are stored with their scale (`{ value, scale }`) and never converted.

### 4.2 Articles (6)

Each article has:
- a headline, dek and kicker
- the editor "[Editor name]", Scholarships Editor
- authorship `researched-with-ai-reviewed`
- a review date and a 5–8 minute read
- 3 "Who it's for" bullets, "What you get" and a pull quote
- 3 "How to apply" steps, a timeline and tips
- a Providia Insight (common mistake + typical timeline)
- optional extra sections

| Article | Level | Read | Angle |
| --- | --- | --- | --- |
| Delta Futures Engineering Scholarship 2026 | NG · UG | 6 min | The canvas article, word for word: full tuition + ₦350,000 stipend, closes 30 Sep |
| Crestfield State STEM Bursary | NG · UG | 5 min | One-off ₦150,000; paperwork (state of origin) is the usual failure point; admission-letter rule is marked verify |
| Iroko Secondary Leavers Scholarship 2026 | NG · Secondary | 6 min | For 2026 school leavers with WAEC/NECO + JAMB ≥ 200; apply before you have an admission letter; note for under-18s |
| West Africa Women in Tech Fellowship | Africa · UG | 7 min | 9-month paid fellowship hosted from Accra; "what changed on 23 Sep" (the Updated badge) |
| Albion Global Master's Award 2027/28 | UK · PG | 8 min | Two referees named at application, letters only at interview; English exemption marked verify |
| Rhine Development Postgraduate Scholarship | Germany · PG | 7 min | One signed reference; language certificate ≤ 2 years old; blocked-account figure deferred to the official page |

### 4.3 Sample persona

`src/lib/demoSeed.ts` ("Explore as Chidera"):
- **Saved:** Delta Futures, Albion Global Master's and the Women in Tech Fellowship.
- **Applications:** Delta Futures (80% ready, in progress), Women in Tech (in progress) and Crestfield (submitted).
- **Vault:** WAEC result, CGPA slip and student ID.
- **Letter:** one referee letter (Dr. Okeke, sample).

---

## 5 · Placeholders and open items

- **Placeholders that must stay bracketed until a real owner exists:** `[Editor name]`, `[PRICE]`, `[X]%`, `[REGION]`, `[PAYMENT PROVIDER]`, `[Company legal name and address]`, `[yourdomain]`, `[Sponsor]`, and the legal body copy.
- **Requirements Matrix:** there are 12 still-to-verify items (`design/requirements-matrix.md`).
- **Legal review:**
  - where the guardian step is legally required (n17)
  - NDPA 2023 + GDPR/UK GDPR wording
  - the TCF CMP setup
- **Phase 2:**
  - real adapters behind `src/services/*`: auth, email, db, AI, storage and geo
  - human review of Scam Shield flags
  - ad code, after the launch checklist is met
