# Legal, System & Launch Checklists

> Derived from the **Checklists** board (`design/canvas/Checklists.dc.html`, text in `design/canvas-text/Checklists.txt`), with template rules from the Legal page (16) and Error & system pages (17) boards.

**Before anyone sees it.**

## 1. Legal & policy pages

These pages are designed on the Public Web page. **One template powers all 10 policy pages** (board 16):
- a plain-language summary card first
- a sticky table of contents
- version history with Compare
- an "Our terms changed" banner

Body copy stays bracketed for counsel until it has been reviewed.

| Page | Route | Must include |
| --- | --- | --- |
| Privacy Policy | `/privacy` | Summary card, TOC, version history; NDPA 2023 + GDPR/UK GDPR sections; a named data-protection contact |
| Cookie Policy | `/cookies` | A live cookie table generated from the CMP scan, by category |
| Terms of Service | `/terms` | |
| Disclaimer | `/disclaimer` | No guarantee of awards or admission; not affiliated with providers unless stated; AI drafts must be reviewed |
| AI Usage & Data Policy | `/ai-policy` | What the AI sees, sub-processors, and that user data does not train models |
| Refund & Cancellation | `/refunds` | |
| Acceptable Use | `/acceptable-use` | |
| Security page | `/security` | Encryption, vault design, responsible-disclosure email |
| Editorial Policy | `/editorial` | Research → AI assist → human review → corrections log |
| Accessibility statement | `/accessibility` | WCAG 2.2 AA target, known gaps, contact |
| About · Contact · Advertise with us | `/about` `/contact` `/advertise` | |
| "Our terms changed" pattern | (banner) | An in-app banner, plus an email only for material changes, 30 days before they take effect |

## 2. System pages

These are designed on the Public Web page (board 17). Every page has **one primary way forward and a secondary way out** (self-critique n8).

| Page | Board | Copy and behaviour |
| --- | --- | --- |
| 404: expired opportunity URL | 17.1 | "This scholarship may have closed" plus similar open ones. Triggered by URL-pattern detection on `/s/*`. |
| 404: generic | 17.2 | "We couldn't find that page" · Search · Go to Home · Browse |
| 500 | 17.3 | "Something went wrong on our side. It's not you. Your work is saved." · Try again · Check status |
| 403 | 17.4 | "This page is private" · Switch account · Go home |
| Session expired | 17.5 | Quick re-login: "You were signed out for safety", then return to the same place with the draft intact |
| Offline (PWA) | 17.6 | Cached saved opportunities: "Your 3 saved scholarships and drafts are still here." |
| Maintenance | 17.7 | "Back in about 20 minutes" · Notify me when it's back |
| Opportunity closed/expired | 17.1 | Same pattern as the expired 404 |
| Rate limit / too many attempts | 17.8 | "Let's slow down a little", with a countdown · Continue with Google |
| Payment failed | 17.9 | "Your payment didn't go through… You haven't been charged." · Try another method |

## 3. Launch checklist

This is a list only, not screens.

- [ ] **Custom domain with HTTPS:** HSTS, security headers, SSL auto-renew
- [ ] **Enough useful, human-reviewed articles before applying for ads**, each with an official source, a "Last verified" date and a named editor
- [ ] **All footer pages live**
- [ ] **Google-certified consent setup for EEA/UK/Switzerland:** an IAB TCF v2.2 CMP; test the TC string in Ad Manager/AdSense
- [ ] **Legal review:** Privacy Policy, Terms, consent wording (Nigeria NDPA + GDPR/UK GDPR)
- [ ] **Named data-protection contact + breach-response plan:** 72-hour regulator notice clock, templates, register
- [ ] **Google sign-in configured:** OAuth consent screen with privacy policy and logo, and the domain verified
- [ ] **Email sending domain verified:** SPF, DKIM, DMARC; open/click tracking OFF on the code domain
- [ ] **Delivery tested on Gmail, Outlook and Yahoo:** the code email lands in Inbox, not Promotions or Spam
- [ ] **Email quota monitoring:** alerts at 70% and 90% of the daily cap; fallback copy live

### Demo-build additions (not on the board)

- [ ] Replace every fictional record in `src/data/opportunities.ts`, and every `[Editor name]`, `[PRICE]`, `[REGION]` and `[Company legal name and address]` placeholder.
- [ ] Confirm every `verify` item in `design/requirements-matrix.json` against an official source before showing it as fact.
- [ ] Remove the "Demo build" ribbon, "Sample" tags and `noindex`.
