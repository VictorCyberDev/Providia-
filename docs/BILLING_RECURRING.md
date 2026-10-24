# Recurring Plus billing (P1)

Status: **core built and tested; not live.** Production still sells one-time prepaid months. Recurring checkout cannot be enabled until the blockers below are cleared.

## Model

- **Payment**: a financial event, `public.payments` (unchanged).
- **Subscription**: a recurring relationship with the provider, `billing_subscriptions` (migration `0036`, not applied).
- **Entitlement**: derived, never a stored boolean. `plusUntil` = later of the prepaid window (`profiles.paid_until`) and the subscription's `paid_through`. The prepaid window is never shortened.

Code: `src/lib/billing/subscription.ts` (pure state machine, classification, charge/plan check, flag gate, checkout disclosure). Tests: `tests/unit/billing-subscription.spec.ts`.

## Rules implemented in the core

- Classes: free, legacy prepaid active/expired, recurring active, cancel at period end, past due, expired, refunded.
- No grace period exists, so none is claimed. A failed renewal never extends access; access ends at the paid-through date.
- Cancellation stops renewal and keeps access to the paid date. A payment arriving after cancellation extends time (money received is honoured) but does not turn renewal back on.
- Events are idempotent; stale events cannot regress status; paid-through only moves forward.
- A charge renews a subscription only when amount, currency and plan all match the plan sold.
- Old one-time payers are never enrolled. Enrolment needs explicit recurring consent (`consent_at`, `consent_text_version` are required columns).
- `recurringEnabled` requires `RECURRING_PLUS=1`, `PAYSTACK_PLAN_CODE` and a live key.

## Blockers (owner-held, not engineering)

1. **No Paystack test key exists in any environment.** `PAYSTACK_SECRET_KEY` is set for production only (names inspected; values never read). Recurring checkout would be tested by charging real cards. That is not allowed under the safety gates.
2. **No Paystack plan exists** (`PAYSTACK_PLAN_CODE` unset), and creating one is a change in the owner's Paystack account.
3. **Official Paystack documentation could not be read from the build environment** (HTTP 403 from paystack.com). Only secondary summaries were reachable. The adapter (initialize with a plan, webhook payload mapping for subscription create / charge success / invoice payment failed / not renew / disable, and the subscription disable call with its token) must be written against the official reference, not those summaries.

## Remaining work once unblocked

1. Owner adds a Paystack test secret key to the Vercel preview environment and creates a test plan.
2. Adapter: normalise verified webhooks into `SubscriptionEvent`, derive `event_key`, verify signature, amount, currency, plan and customer mapping, write `billing_webhook_events`, and update `billing_subscriptions`.
3. Server routes: start recurring checkout (consent + disclosure), cancel (calls the provider; a local flag is not cancellation), status.
4. Plan page and `/pricing` copy; `/refunds` wording for subscriptions.
5. Billing Control Room aggregates (no card data, no secrets).
6. Apply `0036` (expand), run the test-mode acceptance, then enable the flag.
