# Signup rollout preflight

This is a release gate, not a migration. The reusable SQL in `scripts/qa/signup-release-preflight.sql` returns aggregate metadata only. It must report `schema_ready = true`, 6/6 checks and no blockers before a release requiring server-authoritative country/Terms completion is eligible for deployment. A green build does not supersede this gate.

Record the literal candidate SHA, tested app URL, active Render deploy ID and current rollback SHA before rollout. The current Render production service auto-deploys when its default branch is updated; do not merge as an experiment. The existing live commit before this release was `abfd04908cbb`; re-read before using it as a rollback reference. Do not use production communication credentials, a real user's record, or a live payment instrument in this check.

## Sequence
1. Run the attached SQL against the disposable local stack, and run the isolated email confirmation / persisted-country test. These prove the code and schema in a controlled stack; they do not prove hosted Google, production SMTP, signed-in learner data, or payments.
2. Stage 0140 and 0141 on an isolated, authorised hosted test stack. Verify real test-account Google and email, preserving verified identity through the local country step, explicit Terms, safe older-account behavior, no accidental provider callback at chooser arrival and no signup event before persistence. Use Paystack test mode only and scoped test learner data. Do not put staging keys in production.
3. Verify the staging SQL is green, the migrated schema and old code coexist, latest exact-head application/SQL tests pass, and the rollback route is ready. Pause if any required test or authorised non-production provider access is missing.
4. For the separately authorised, coordinated production window, apply only reviewed additive changes, rerun the read-only SQL, and stop if it is not 6/6. Only then advance the tested app candidate. Confirm public and signed-in smoke paths and logs. Never turn on the completion gate if proof is missing.
5. If the rollout has to stop, disable feature enforcement and restore the last verified app together. Disabling the flag alone does not restore an app whose signup always calls the new completion procedure. Preserve the append-only authority evidence and old account records; do not automatically drop migrations.

A Dec 3 read-only production check returned 0/6 because the new authority tables, schema fields and procedure are not present. This is expected before production commissioning and means do not ship the mandatory signup path yet.
