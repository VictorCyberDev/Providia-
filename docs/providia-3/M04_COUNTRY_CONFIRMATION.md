# M04 — explicit country confirmation

**Implementation branch:** `m04/country-confirmation-20261227`  
**Status:** code and tests staged; not merged, migrated or deployed.

## Why this work is required

Read-only production data on 2026-12-27 showed 291 synced users:
- 230 have an IP-derived country suggestion, not a confirmed choice.
- 29 selected a country manually.
- 32 have no country.
- Among the 238 onboarded users, 188 are still IP-derived, 23 are manually selected and 27 have no country.

The app stores the active profile in `user_state.state.profile`; the separate `profiles.country` column is empty for all 300 rows because the auth trigger inserts only ID and full name. The legacy migration copies only manually selected country values. It does not convert IP-derived guesses into consent.

## Behaviour implemented

1. IP country detection is displayed as a **suggestion** with explicit Confirm and Change actions.
2. Manual country selection is an affirmative choice.
3. Email signup cannot request completion without a confirmed ISO alpha-2 country.
4. New Google identities no longer auto-complete in the OAuth callback. They are sent through `/signup/google` to complete country, phone, level and Terms.
5. `completeSignup` enforces confirmation and persists the country before local account completion.
6. Existing onboarded users retain app access. They receive a non-blocking country-confirmation notice; users still in onboarding must confirm before proceeding.
7. Legacy manually selected values are inferred as confirmed; IP-derived values are not. This normalization is applied to local and synced state.

## Database design

Migration `20261227220000_profile_country_confirmation.sql`:
- Backfills only `countrySource='manual'` values with valid two-letter country codes and only where `profiles.country` is blank.
- Adds `public.profile_set_confirmed_country(text)`, a narrow SECURITY DEFINER RPC with pinned `search_path`.
- The RPC requires `auth.uid()`, validates the country code and updates only the caller's profile.
- EXECUTE is revoked from PUBLIC/anon and granted to authenticated.
- No broad UPDATE grant is added to `profiles`.

## Verification added

- `tests/unit/profile-country.spec.ts`: legacy/manual/IP/empty-country normalization.
- `tests/signup-country.spec.ts`: detected-country confirmation, email signup gate and manual selection.
- `tests/sql/profile-country-confirmation.sql`: safe backfill, IP-suggestion exclusion, caller-bound RPC, invalid-code rejection and least-privilege assertions.

## Release order

1. Run the SQL migration rehearsal and all CI checks on the exact PR head.
2. Apply the migration through the approved migration pathway.
3. Deploy the application code.
4. Smoke-test email signup, Google signup, existing-account login and legacy country confirmation.
5. Verify the 29 manual legacy rows are backfilled and the 230 IP-derived values remain unconfirmed until users act.

Do not mark M04 complete until the migration, exact-head tests and production smoke tests are all evidenced. Do not store IP addresses as profile country or treat IP detection as eligibility evidence.
