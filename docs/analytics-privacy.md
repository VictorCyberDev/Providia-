# Analytics: what is recorded, on what basis, and what is still undecided

This is an engineering record, not legal advice. It states what the code does and what a person with authority must decide.

## Three sinks

| Sink | Linked to a person? | What | Basis in code |
|---|---|---|---|
| `/api/t` (first-party counter) | No (daily-salted visitor hash, IP never stored) | Event **names**, page views, time on page | Existing; needs no choice. Product events and `shadow_*` category names also go here, without properties. |
| `record_product_event` (migration 0139), **optional tier** | Yes, by internal account id | Any allow-listed event with coarse properties | Only when the person has the optional "anonymised improvement data" choice ON. |
| `record_product_event`, **essential tier** | Yes, by internal account id | The 13 events in `ESSENTIAL_EVENTS` (src/domain/analytics/events.ts), with only `ESSENTIAL_PROP_KEYS` | **Disabled.** Needs `NEXT_PUBLIC_ESSENTIAL_TELEMETRY=on`, set deliberately after the decision below. |

## Why the essential tier exists

Recording only for people who opt in biases activation and retention (opt-in users differ from everyone). The essential tier is the smallest account-linked set that makes "did the core workflow work" measurable: account id, event name, time, coarse dimensions. No name, email, phone, document content, passport, exam number, financial data or essay text is ever included (`scrubProperties`, tested).

## Why it is off

The current privacy text says visit counts "can't be linked to you" and are "never tied to your account". Turning the essential tier on makes some product events account-linked, which that wording does not cover. Someone responsible for privacy must decide whether to rely on a basis for operationally necessary telemetry, and then update the copy. Until then the essential tier is inert and activation/retention are measured only for people who opted in (the SQL summary states how many accounts that is).

## Copy that would need adding if enabled (for review, not applied)

"To check that sign-up, matching and applications work, Providia records a short list of product events against your account (for example, that you saved a scholarship). Each record holds only your account number, the event name, the time and coarse details such as your education level. It never holds your name, email, documents or what you write. [State the basis chosen.]"

## Retention measurement

`product_activation_summary(p_days)` (service role only) returns the funnel, the qualified-opportunity-activation count and D1/D3/D7/D30 for activated vs not. Breakdown by education country, device or acquisition source is **not** exposed: small segments can identify people, and `analytics_events` already has k-anonymity protections for those cuts. Add segments only with a minimum group size.
