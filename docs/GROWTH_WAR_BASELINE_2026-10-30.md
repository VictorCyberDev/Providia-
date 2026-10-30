# Growth War baseline, 2026-10-30

Read from the live Supabase project (read-only aggregate queries; no personal data in this file). Targets are stretch goals, not forecasts.

## Production state

| Metric | Value | Note |
|---|---|---|
| Registered accounts | 241 | `auth.users`; includes any test/admin accounts (not yet separated) |
| Signups, last 7 days | 44 (6.3/day) | |
| Signups, last 24 hours | 2 | |
| Real successful payments (not refunded) | 1 (1 payer) | |
| Profiles with a non-free plan | 3 | Only 1 has a real payment; the other 2 are not counted as payers |
| Users with a Learn enrolment | 6 | |
| Users with a tracked application | 0 | |
| Referrals / referral link visits / referred signups | 0 / 0 / 0 | |
| Growth experiments / outcomes / partners | 0 / 0 / 0 | Growth OS is infrastructure only |
| Profiles with a stored country | 0 of 241 | Country is not captured, so market mix is unknown |

## Database reconciliation: still open

Migration ledger has 86 rows, latest `20261027010148`. Still true on 2026-10-30:

- `mastery_record_attempt` does not exist (mastery attempts fail).
- Variant functions `partners_claim_send` / `partners_release_send_claim` and the delete-blocking triggers on learner evidence and career snapshots still exist.
- `lead_dossiers` (migration 0114) does not exist.

`supabase/reconcile/01_reconcile_to_repo.sql` then `02_apply_0114.sql` still match this state. Checked against today's rows: the only drops are the delete-blocking triggers and unused claim columns (`growth_outreach` has 0 rows); the new `growth_content_sources` constraint is added `NOT VALID`, so its 1,671 existing rows are not rejected. `career_snapshots` now holds 6 rows; the script touches only a trigger on that table, not its rows. Backups/point-in-time recovery could not be confirmed through the connector; confirm in the Supabase dashboard before running.

Not applied by me: the connector's confirmation prompt did not reach the owner on the same class of SQL earlier, and re-typing 87 KB of security SQL by hand would risk transcription errors. Run both files in the Supabase SQL editor.

## Pace (recomputed from live counts)

| | Users | Paid |
|---|---|---|
| Now | 241 | 1 |
| Target (2026-12-31) | 10,000 | 1,000 |
| Days remaining | 62 | 62 |
| Required per day | 157.4 | 16.1 |
| Trailing 7-day actual | 6.3 | 0 new payers known |

At the trailing rate the user target is missed by about 25x; this is the number to move.

## Definitions adopted

- **Activation (canonical):** within 7 days of signup, the user commits to one opportunity or career goal (application plan created, or a career goal set with an accepted next action). A signup, a saved item or a page view alone is not activation.
- **Real active payer:** a successful, unrefunded payment inside its paid period, on a non-admin, non-test account. Manual Plus grants, trials and refunded payments are excluded.
