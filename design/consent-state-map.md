# Consent State Map

> Derived from the **Consent State Map** board (`design/canvas/ConsentMap.dc.html`, text in `design/canvas-text/ConsentMap.txt`). Implemented through `actions.setCookieConsent` and `actions.setAccountConsent` in `src/lib/store.ts`.

**What runs, under which choice.**

- Everywhere defaults to the strictest setting.
- **Cookie consent** (the device) and **account consent** (the person) are separate layers and are never bundled.
- Every change stores the **timestamp, policy version, region and UI variant** shown.

## State table

"—" means not applicable to that state. "(cookie choice)" means the value follows the device's cookie layer.

| State | Strictly necessary | Analytics | Personalisation | Advertising | Marketing msgs | AI reads profile | Anon. improve | Data actually processed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| First visit, no choice yet (all regions) | On | Off | Off | Off | Off | — | — | Session cookie, CSRF, load balancer, consent cookie. Ad slots show nothing. IP used once for country, then discarded. |
| Reject all | On | Off | Off | Off | Off | Off | Off | Same as first visit. Matches use only the country and level typed in the profile. Articles show house promos only. |
| Accept all (outside EEA/UK/CH) | On | On | On | On | — | — | — | Analytics (first-party, e.g. Plausible/Umami self-hosted); ad personalisation on public articles only. Marketing messages still need their own opt-in. |
| EEA/UK/CH · TCF: accept all purposes | On | On | On | On | Off | — | — | TC string stored; Google receives consent via the certified CMP. Legitimate-interest purposes are listed with "Object" buttons. |
| EEA/UK/CH · TCF: reject all | On | Off | Off | Non-personalised ads | Off | — | — | Non-personalised (contextual) ads may still show where the ad provider allows. Frequency capping only under limited-ads rules. |
| Custom: analytics only | On | On | Off | Off | Off | — | — | Aggregate page and funnel metrics. No cross-site identifiers. |
| Signed-in · personalise matches ON | On | (cookie choice) | On | (cookie choice) | — | Off | Off | Profile fields (level, course, CGPA, country) rank opportunities. Nothing leaves Providia. |
| Signed-in · AI drafting ON | — | — | — | — | — | On | — | The AI model reads only the fields and Vault files the user picks for that draft. Sub-processor noted; no training on user data (see AI policy). |
| Under-18 user | On | Aggregate only | Basic, by level | Off | Off | With guardian OK | Off | No personalised ads, ever. Guardian consent where the law requires it. Minimal fields; no document upload before the guardian step. |
| Consent withdrawn later | On | Off | Off | Off | Off | Off | Off | Stops from the next request; cookies deleted; analytics IDs rotated; the withdrawal is logged with timestamp and policy version. |

## Always, regardless of cookies

Account data needed to run the service is processed under contract: name, email, phone, country and level. Security logs and the consent log itself are also processed. Each one is explained on sign-up in one line.

## Documents & results

A separate, explicit consent card appears before the first upload or CGPA entry. It covers:
- **what** is stored
- **why**
- **where** it is stored
- **who** sees it
- **retention**: until deleted, or 30 days after account deletion
- **how** to delete it

The checkbox is unticked by default, and the card is shown once (Onboarding 5.4).

## Channels

- In-app and web push are opt-in per device.
- Email is only for security codes and critical alerts, plus an optional weekly digest that is **off** by default.
- **No SMS or WhatsApp anywhere.**

## Related UI rules (Cookies and Privacy boards, self-critique n9, n25, n26)

- **Cookie banner:**
  - Reject all and Accept all are **identical secondary buttons**, side by side. Manage choices has the same weight.
  - The banner is a bottom card, and the page stays usable behind it.
  - Nothing optional loads until a choice is made.
- **TCF variant (EEA/UK/CH):** it names the partner count, lists purposes, and has an **Object** button for every legitimate-interest purpose, plus "Object to all".
- **Cookie settings:** a persistent link in every footer (always the last item) and in Me › Privacy.
- **Sign-up:** only Terms and age are required. Optional toggles (personalise, AI reads profile, anonymised improvement, reminders) are collapsed, all off, and never block the button.
- **Me › Privacy:**
  - Shows live toggles with "On since [date]". Withdrawing is one tap, the same effort as giving.
  - Consent history lists each change with its date and policy version.
