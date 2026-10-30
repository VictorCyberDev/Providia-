# Global copy audit, 2026-10-30

Search: `Nigeria|Nigerian|NGN|₦|naira|Lagos` across `src` (excluding `src/data`, which is real country and eligibility data). Each hit is classified.

| Class | Where | Decision |
|---|---|---|
| A. Legally required | `src/components/web/legal-content.ts` (controller under the Nigeria Data Protection Act, NDPC complaints, governing law, breach notice); `src/lib/company.ts` (registered country, payment provider location); `src/app/app/me/privacy/complaint/page.tsx` and `DataStoredSheet.tsx` (shown only when the user's country is Nigeria) | Kept, narrowly. Not spread into product copy. |
| B. Real market or user data | `src/data/*`, `src/components/web/topics.ts` and `src/content/guides.ts` (country pages and guides that say so in their titles), `components/auth/validation.ts` (phone rules per country), `cgpa.ts` (grading scale per country), `letterheads-ng.ts` (the Nigerian letterhead library), admin market labels | Kept as data. |
| C. Payment or price implementation | `Plus` price and currency | Replaced. Prices come from the server price book (`price_book`), formatted with `Intl`. `PLUS.priceNgn`, `PLUS.label` and `formatNgn` remain only as a deprecated legacy base. The Paystack code no longer hard-codes NGN. |
| D. Generic product or marketing copy | Hero badge, site title and description, About, footer link, guides description, scholarship hub fallback text, admin insights AI prompt, Terms price sentence, receipt text | Rewritten to global wording; the company origin is stated once in About. |
| D. Default country | Landing "open now" and country chips, `/scholarships` grouping, onboarding, profile editor, privacy pages, signup popular list | No country is assumed. Unknown stays unknown; the profile country list is every country with data; chips are no longer Nigeria-first. |
| E. Test fixtures | Several tests use Nigerian examples as data | Left where they test real Nigerian-specific behaviour. |

Remaining by design: opportunity listings whose text quotes a naira amount (real data), and the Nigerian letterhead library (a real feature for Nigerian universities).

Not audited line by line: the email templates in `src/lib/reminders.ts` and the long guide articles; they contain no single-country product identity in the searched terms.
