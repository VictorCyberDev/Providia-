# Product rules and assumptions (Phase 1)

The canonical `docs/PRODUCT-SPEC.md` was not available. These rules come from the
written brief. Items marked **(assumed)** are our reading of it and need confirming against the real spec.

## Non-negotiables (from the brief)
1. **Email-only codes.** Sign-in codes go by email only. There is no SMS or WhatsApp anywhere in the product: no auth, no notifications, no contact.
2. **Phone is required but never verified.** Onboarding collects a phone number, validated for format with libphonenumber-js. The UI says plainly that it is not verified and that we will never text or call about sign-in. **(assumed purpose: account recovery contact for support, shown only to the user)**
3. **Country auto-detect** comes from the `x-vercel-ip-country` header via `src/proxy.ts`. The user can always change it. The IP address is never stored or logged.
4. **No ads in the logged-in app.** Ad slots exist only as labelled placeholders on public article pages for signed-out visitors, and only render as placeholders (no ad code) in Phase 1.
5. **Unbundled consent.**
   - The banner has equal-weight Accept all, Reject all and Choose buttons.
   - Each purpose is its own toggle: preferences, analytics, ads, personalised ads.
   - Strictly necessary storage is explained but not toggleable.
   - At sign-up, the Terms, marketing email and AI document processing each get their own control, and the optional ones are unticked by default. Consent to the Terms is never bundled with marketing.
   - A local consent log records every change (Phase 2: server consent log).
6. **Scam Shield.**
   - Listings that match scam patterns carry a prominent warning and are never recommended or matched.
   - `/check` lets anyone paste a message or link and get a transparent, signal-by-signal risk readout.
   - The sample data includes 3 scam-pattern examples.
7. **Honest AI authorship.**
   - AI output is always labelled as an AI suggestion.
   - Nothing is inserted without an explicit tap.
   - An authorship meter shows how much of each draft came from AI.
   - We never offer to "humanise" text or to evade detection.
   - Recommendation letters are written by the referee. Providia only helps the student ask (a request email and a brag sheet).
   - Editorial articles show whether a human wrote them or they were AI-assisted, and who reviewed them.
8. **Sample-data honesty.** Every opportunity, article, provider and admin number is fictional and labelled "Sample". There is a site-wide "Demo build, sample data" ribbon and `noindex` everywhere (robots.txt, meta tag, `X-Robots-Tag`).
9. **Requirements matrix.** Requirements marked `verify` show a "Verify with provider" badge everywhere. They are never stated as fact and don't count toward readiness until the student confirms them.

## Assumed product decisions
- **Plans (assumed):** Free, Plus and Pro. Prices are fictional and shown in the local currency label only. Payments are simulated, and there is a payment-failed state.
- **Email quota states (assumed):**
  - `ok`: normal.
  - `near`: codes may be slow, with a longer resend timer.
  - `exhausted`: we can't send codes right now, so we suggest Google or trying again later. Nothing is lost.
- **CGPA calculator:** converts common scales (4.0, 5.0, 7.0, 10.0, percentage, UK classes) to an *estimated* 4.0 equivalent and says clearly that institutions convert differently.
- **Vault:** files stay in this browser (IndexedDB) and are never uploaded. Sensitive document types (passport, financial) get extra warnings. AI document processing is a separate, off-by-default consent.
- **Quick Panel:** theme, reduce motion, haptics, data saver, deadline reminders, install, and text size.
