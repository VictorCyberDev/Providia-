# Production migration reconciliation (forensic, read-only phase)

Status: **findings only. No repair has been applied. No production write of any kind was made.**
Date: 2026-10-21. Live project: `Providia` (`lspjcibznfeqvwoqpquz`, Postgres 17). Repo: migrations `0000`–`0035` at production `05e107d`.

## Method

1. Read `supabase_migrations.schema_migrations` (version, name, stored SQL).
2. Normalised each stored statement (comments removed, whitespace collapsed) and hashed it. Hashed the repo files the same way.
3. Replayed all 36 repo migrations, in order, into a scratch PostgreSQL 16 with Supabase stubs (`auth`, `storage`, `vault`, `cron`, `net`, roles). Harness changes: the two `create extension pg_cron/pg_net` lines are skipped, and six empty stand-ins for the pre-Providia "legacy" tables are created so `0000` can run (see finding F1).
4. Fingerprinted the replayed schema and the live schema with the same catalog query (columns, types, nullability, defaults, constraints, indexes, RLS flags, policies including `storage.objects`, function bodies / security definer / `search_path` / execute grants, triggers, table and column grants, cron job names and schedules, buckets, schema ACLs). Compared per-category hashes, then drilled into any category that differed.

Not covered by the fingerprint: row data and seed rows (for example `private.settings`), extension versions, cron job command text, sequence values, object ownership. These need a separate check before any repair is signed off.

## Result in one line

All 36 repo migrations replay cleanly. Live schema equals the replayed schema in 10 of 12 fingerprint categories, byte for byte. The remaining drift is small and fully listed below. The ledger, not the schema, is what disagrees.

## Per-category comparison

| Category | Local replay | Live | Verdict |
|---|---|---|---|
| columns | 346 | 347 | differs: F2 |
| relations + RLS flags | 57 | 57 | identical |
| constraints / FKs | 157 | 157 | identical |
| indexes | 91 | 91 | identical |
| policies (public + storage) | 33 | 33 | identical |
| functions | 53 | 53 | 6 hash differences; 5 are comment-only, 1 real (F3) |
| triggers | 15 | 15 | identical |
| table grants (anon / authenticated / service_role) | 97 | 97 | identical |
| `profiles` column grants | 57 | 57 | identical |
| cron jobs (name, schedule, active) | 4 | 4 | identical |
| schema ACLs (`private`, `legacy`) | 2 | 2 | identical |
| storage buckets | 1 | 2 | differs: F4 |

## Ledger versus repo

The live ledger has 26 entries with timestamp versions (`2026…`). Repo files use numeric prefixes (`0000`…). The two schemes cannot be compared by version, only by content.

| Repo migration | Remote ledger entry | Stored SQL vs repo (normalised) | Live schema | Action (proposed) |
|---|---|---|---|---|
| 0000 move_legacy_tables | `…021005 move_legacy_tables` | identical | `legacy` schema with 6 tables present | none |
| 0001 init | `…021052 providia_init`, plus `…135531 account_method_lookup`, `…140601 inbox_messages` | not identical (repo 0001 contains the two later live entries) | every object present, fingerprint identical | map 3 ledger rows to repo 0001; verify statement-level diff (open) |
| 0002 claim_referral | `…164421` | identical | identical | none |
| 0003 ai_usage | `…165545` | identical | `ai_take` differs (F3) | see F3 |
| 0004 collector | `…172128` | identical | `collected_posts` differs (F2) | see F2 |
| 0005 collector_schedule | `…174415` | not identical: the ledger copy carries a secret literal (F5) and `collector-process` at `*/20`; repo and live use `*/10` | cron identical to repo | see F5 |
| 0006 alerts | none | n/a | `uptime-check` cron, `private.uptime`, `alert_owner` present | record as applied (no SQL rerun) |
| 0007 user_data | none | n/a | `user_state`, `account_deletions`, `vault` bucket and policies present | record as applied |
| 0008 plus_server | none | n/a | functions and `is_plus` present, grants identical | record as applied |
| 0009 letterhead_claims | none | n/a | present | record as applied |
| 0010 email_reminders | none | n/a | `email_log`, `email_optouts` present | record as applied |
| 0011 letter_shares | none | n/a | present | record as applied |
| 0012 ai_features | none | n/a | `ai_feature_uses`, `ai_take_feature` present | record as applied |
| 0013 analytics | none | n/a | `analytics_events` (18 columns) identical | record as applied |
| 0014 plus_trial | none | n/a | present | record as applied |
| 0015 uptime_brevo | none | n/a | present | record as applied |
| 0016 paystack | none | n/a | `payments` (16 columns), `apply_paystack_payment`, `refund_paystack_payment` identical | record as applied |
| 0017 trial_fix_network_limit | none | n/a | `trial_claims`, `start_plus_trial_for` (see F3) | record as applied |
| 0018 m1 reliability | `…021258` | identical | identical | none |
| 0019 m1 rls and fk perf | `…021313` | not identical (textual) | policies and indexes identical | verify statement diff (open) |
| 0020 m1 error correlation | `…021319` | identical | identical | none |
| 0021 m2 domain core | `…070718` | not identical (textual) | identical | verify statement diff (open) |
| 0022–0023 m2 | `…071805`, `…072623` | identical | identical | none |
| 0024–0035 m3 | `…151854` … `…152325` | identical | identical (comment-only function differences) | none |

"Record as applied" means: insert a ledger row **without running the SQL**. It must be done only after the open items are closed and the owner signs off. It is not done yet.

## Findings

**F1. A fresh database cannot be built from the repo alone.** `0000` moves six tables that only exist in the live project's history (an earlier attempt). On an empty database it fails at its first `alter table`. A clean-environment process must pre-create or skip them. The `legacy` tables are empty and unused by the app.

**F2. `public.collected_posts.official_hint text null` exists live, in no migration.** The code reads it (`src/lib/collector/pipeline.ts`, the `select` on queued posts). A database built from the repo would break the collector. Capture as an additive, idempotent `alter table … add column if not exists`.

**F3. `public.ai_take(p_limit)`: live caps usage at 40 a day, repo says 20.** Same body otherwise. `0003` is in the ledger with the 20 version, so the live function was changed afterwards, outside migrations. The other five function hash differences (`ai_take_feature`, `analytics_report`, `m3_update_source_health`, `start_plus_trial_for`, `opportunity_domain_kind`) disappear when comments are stripped: the ledger and the live bodies carry no in-body comments, the repo files do. Live is the authority: capture 40.

**F4. A second storage bucket `documents` (private, 10 MiB) exists live and in no migration.** No repo code was found that uses it in this pass (to confirm). Capture or document as unused.

**F5. The stored ledger SQL for `collector_schedule` contains a secret literal.** It is the value passed to `vault.create_secret`, stored in clear text in `supabase_migrations.schema_migrations`. The repo copy uses a placeholder. This is not reproduced here. Owner action: rotate the collector cron secret, and decide whether to blank the ledger text. Neither was done.

**F6. The ledger records no entry for repo migrations `0006`–`0017`.** Their effects are present and fingerprint-identical. The ledger omits them, so a tool that trusts the ledger would try to re-apply them.

**F7. Version naming.** Remote versions are timestamps; repo files are numbered. Whichever scheme becomes canonical, repair identifiers must be taken from `supabase migration list --linked`, not guessed. The Supabase CLI is not installed in this environment and no linked credentials are available here. The repair step therefore needs either the CLI run by the owner or an explicit decision to write ledger rows through SQL.

## Open items before any repair

1. Statement-level diff of repo `0001`, `0019`, `0021` against the ledger copies.
2. Seed and data assumptions (`private.settings` rows, `collector_state`), extension versions.
3. Decide canonical process: keep numbered files and repair with explicit versions, or rename to the remote timestamps.
4. Capture migration for F2, F3 and F4 (additive only), with the DDL not re-run on production.
5. Run the Supabase security and performance advisors before and after.
6. Fresh-schema recreation under the chosen process (scratch replay above succeeds with the F1 workaround).

## Safety record

No row was read except ledger metadata, catalog metadata, and one `payments` status line (status, channel, currency, date, count) to judge payment mode. No row was written. No DDL was run on the live project. No secret was copied into the repo.
