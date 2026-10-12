# Providia M1 — Reliability, Security & Analytics Contracts

Status: M1 reviewed and merged. Production database migrations `0018`–`0020` were applied successfully before application deployment. This documentation-only closure commit authorizes deployment of the already-reviewed M1 code. **M2 is not authorized.**

## Frozen parent

- Repository: `VictorCyberDev/Providia-`
- Production branch at M1 start: `claude/modest-pascal-y5o1bu`
- M1 parent: `7663058eae1cbb5b53f71cb41069185d5e02fd3e`
- Reviewed M1 head: `d8660e77ff8756317f2933493af1033c3a25f32e`
- M1 merge commit: `04d4ce5bc43e9bafe461e9734e0901a9973ccc56`

## Contracts implemented

### Release reliability

- CI validates typecheck, lint, production build and the existing Playwright suite.
- The service worker is versioned by Vercel deployment identity rather than a hard-coded cache version.
- Only Providia-owned non-current runtime caches are removed; the saved-opportunity offline cache intentionally survives deployments.
- Client/server error events record Vercel deployment ID and Git SHA when available so regressions can be correlated to a release.

### Analytics truth

- The historical `visitor` field remains a privacy-preserving daily hash. Across a multi-day report it is a **visitor-day**, not a unique person.
- Conversion uses a random first-party session identifier kept in `sessionStorage` only. It is not a durable person identifier and is not shared with third parties.
- Historical rows without a session identifier are never silently mixed into session conversion.
- During rollout, signup counts are aligned to the later of the selected report window and the first measured session, so numerator and denominator cover the same time window.
- Current-total Plus membership is not presented as a stage inside a time-window signup funnel.
- Admin Overview explicitly labels live database data versus the current published deployment snapshot.

### Security and database performance

- Client roles lose execution permission on the legacy `account_method(text)` SECURITY DEFINER function. The function is retained for service-role use.
- Existing RLS access semantics are preserved while `auth.uid()` evaluation is converted to init-plan form where Supabase identified per-row re-evaluation.
- Current non-legacy foreign-key columns identified by the Supabase performance adviser receive covering indexes.
- No permissive RLS policies are added merely to silence adviser warnings on server-only/legacy tables.
- Intentional authenticated SECURITY DEFINER product RPCs are not revoked without a function-by-function abuse and dependency review.

## Production rollout order

The application code expects the additive M1 columns, so the order is deliberate:

1. Re-verify production branch/SHA and that the M1 PR head is the reviewed head.
2. Apply `0018_m1_reliability_security_analytics.sql`.
3. Apply `0019_m1_rls_and_fk_performance.sql`.
4. Apply `0020_m1_error_release_correlation.sql`.
5. Re-run Supabase security/performance advisers and verify only intended findings changed.
6. Deploy the reviewed application commit.
7. Run production smoke checks for public pages, auth, Admin Insights/System, saved opportunities/offline update, applications/Vault, and Paystack entitlement verification.
8. Confirm new analytics events include `session_id` where supported and new errors include release identity.
9. Observe production before authorizing M2.

Migrations `0018`–`0020` were applied successfully before merge/deployment. Post-migration adviser verification cleared the `account_method` client-execution finding, current non-legacy missing-FK findings, and the targeted RLS per-row auth evaluation findings.

The migrations are additive/backwards-compatible with the previous application except for the deliberate removal of client execution on `account_method(text)`, for which no current application dependency was found. If the application must be rolled back, retain the additive database changes unless an independent database rollback is specifically reviewed.

## Platform controls still requiring explicit production action

These are not represented as “fixed” by this branch:

- **Leaked-password protection:** Supabase Auth adviser reports it disabled. The connected Supabase management tool does not expose the Auth configuration mutation needed to enable this setting.
- **Production branch protection:** the production branch was unprotected during M0/M1 preflight. The connected GitHub App does not have repository-administration permission to configure branch protection/rulesets.
- **Vercel preview build quota:** branch previews have reported a Vercel build-rate-limit status. This is an account/platform quota signal, not a code-test failure, but it must not be confused with CI validation.
- **`pg_net` in `public`:** Supabase flags its schema placement. Do not move it blindly because the verified collector scheduler uses `net.http_post`; relocate only after compatibility is proven.
- **Admin MFA/RBAC/step-up:** current Admin is authenticated and email-allowlisted. MFA, role separation, sensitive-action step-up and a durable audit trail remain required before broader staff access.
- **Legacy/no-policy tables and `private.trial_claims` primary-key design:** do not invent access policies or key semantics solely to clear adviser warnings. Resolve with an explicit ownership/data-lifecycle decision.

## Regression invariants

M1 must not weaken:

- Paystack server-side transaction verification, amount/currency/reference checks, idempotent entitlement, or isolated refund reversal.
- existing user-state/Vault ownership and privacy.
- existing public opportunity URLs/canonical behavior.
- collector cadence or publication semantics.
- reviewed opportunity precedence.
- existing Plus entitlements.
- private/Admin noindex boundaries.

M2 is not authorized by this document.
