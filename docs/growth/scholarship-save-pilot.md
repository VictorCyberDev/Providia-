# Scholarship-to-first-save pilot

**Hypothesis.** An applicant will finish signup more often when they can return to the exact scholarship they intended to save. We change one optional account action, not search ranking, the official application path, email preferences or plan prices.

- Signed-out applicants can choose “Create a free account to save this scholarship.” The pilot does not create an account or save an award; normal account steps remain separate from optional analytics consent. The chosen public slug is saved for 30 minutes in the same tab, without PII or cross-tab tracking. The signed-in app presents a dismissible way back to the article, where the applicant chooses Save. Direct signed-in visitors open the actual listing instead of landing on the generic app homepage.
- Official links remain public, work without JavaScript or account, and are presented alongside the CTA. No email reminder or award is promised. No new outgoing message runs.
- The feature does not tag an internal transition as organic. Existing acquisition is preserved. New measurement requires cookie analytics consent at both the explicit start and the explicit save, through the existing first-party collector. Legacy/unchecked same-tab markers can resume a save without generating an attributed completion. A duplicate same-listing click does not count as a new attempt or extend the 30-minute expiration. A new, explicit click after opting in may start measurement; a later consent change at save does not retroactively attribute a start. The event payload includes no new personal attributes; standard collection uses the existing session ID and public route path. An actual explicit save, not an intent click, consumes the marker.
- Cross-device signup, new-tab or blocked-storage visits and late finishes may not be joined to the initial CTA; absence is not abandonment. These pilot events do not verify that an account was newly created. Use the separate verified-account signup reporting for that KPI. A completion records an explicit in-app save in the device store; it is not a receipt that authenticated cloud sync finished. Prove durable account save separately. This is a funnel pilot, not an A/B test or proof of incrementality.

## QA and release
Run `npx playwright test --project=unit tests/unit/scholarship-save-intent.spec.ts` and
`npx playwright test --project=mobile-chromium --project=desktop tests/scholarship-save-continuation.spec.ts tests/scholarship-conversion-seo.spec.ts`
against the relevant production-style preview. In hosted staging additionally verify email and Google signup in the same tab, existing log-in, analytics accept and reject, and actual account save after hard reload. Check that the provider link remains accessible without cookies/JS and that no marketing permissions change. Rollback via `NEXT_PUBLIC_SCHOLARSHIP_SAVE_PILOT=0` and rebuild or revert the pilot commit; this leaves app saves and official links intact.

## Readout, using existing private analytics
Use a fixed 14-day window plus 30 minutes of completion grace. Primary KPI: unique analytics-consenting CTA-start sessions that explicitly save within 30 minutes. Compare descriptively with past article-to-signup and overall saves; the old generic CTA cannot supply a directly comparable attributed completion baseline. Secondary guardrail: ratio of distinct consented sessions clicking the official provider link to consenting article visit sessions where measurable, with a manual check of placement because narrower consent gating changes the counting baseline. Track absolute counts alongside all rates. Fewer than 50 start sessions: treat as directional, not evidence to scale. External share or channel comparisons should be based on observed entry source, never the internal CTA. Early success means iterate on the next useful event (document checklist or active reminder opt-in), not a paywall.

```sql
-- Change this start timestamp after production smoke passes. Run read-only.
with settings as (
  select '2026-12-03 00:00:00+00'::timestamptz as begins
), starts as (
  select e.session_id, min(e.at) as first_start
  from analytics_events e cross join settings s
  where e.name = 'scholarship_save_signup_start' and e.session_id is not null
    and e.at >= s.begins and e.at < s.begins + interval '14 days'
  group by e.session_id
), completed as (
  select distinct s.session_id
  from starts s join analytics_events e on e.session_id = s.session_id
  where e.name = 'scholarship_save_signup_complete'
    and e.at >= s.first_start and e.at <= s.first_start + interval '30 minutes'
)
select count(*) as starting_sessions, count(c.session_id) as completed_sessions,
       round(100.0 * count(c.session_id) / nullif(count(*), 0), 2) as completion_pct
from starts s left join completed c using (session_id);
```

## Hosted QA matrix (before publishing)

Use a consented disposable test account and a currently open programme whose public URL renders the pilot CTA. Begin each case in a new browser profile/tab, with a known save-list state; do not use a real scholarship application or trigger third-party outreach.

| Case | Actions | Required evidence |
| --- | --- | --- |
| Email (adult) | Open programme → choose the pilot CTA → continue with email → verify controlled inbox code → finish required signup checks → proceed to onboarding | Before onboarding, no saved item or completion event. After onboarding or its optional skip, exact programme is recoverable; only pressing Save creates the save. Hard reload and confirm persisted state. |
| Google (adult) | Start from a fresh pilot click in the same tab, choose authorised test Google account, complete provider exchange and Providia required checks, then onboarding | The authentication provider path returns to the original tab; the same programme and explicit save work without storing provider credentials in the pilot. Closing or cancelling Google's chooser produces no completion; retry before 30 minutes is allowed. |
| Consent reject vs accept | With analytics rejected, complete the flow. Repeat with analytics accepted. Inspect same-origin `/api/t` requests from a normal browser (the existing collector does not emit under Playwright webdriver). | Functionality is identical. Rejected or unset consent emits neither pilot event. Accepted consent produces start on CTA, then complete only on explicit save for the same listed scholarship, and does not modify marketing or reminder preferences. |
| Browse and edge cases | Open official provider without an account, disable JS, try another listing after starting intent, dismiss marker, switch/close tab, expire marker (30 minutes) | Official URL stays ungated. Another listing cannot consume this intent. No automatic saves, no “you will receive a reminder” claim, and no requirement to finish or buy Plus. Records lost across tabs or expirations are reported as coverage limits rather than inferred abandonments. |

The demo integration test seeds an eligible post-authenticated session and checks the onboarding handoff. It does **not** test Google’s actual provider or email delivery. Do not describe this verification as live OAuth, account activation rate, successful scholarship application, paid conversion, or incremental growth without matching evidence.
