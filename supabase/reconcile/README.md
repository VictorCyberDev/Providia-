# Reconcile the live database to the repository

A review on 2026-10-27 found the live project's migration history lists every migration from 0045 to 0113, but several were applied as rewritten SQL, not as the repository's files. The differences that matter:

- **0105 was not applied as written.** Missing live: per-learner rate limits for interviews and mastery submissions, the career goal cap, the atomic `mastery_record_attempt(...)` function the app calls (so mastery assessment attempts fail), and the `declare_skill` validation. Present live but not in the repository: two triggers that block every delete on `learner_evidence` and `career_snapshots`, which would also block deleting an account that has any learner evidence.
- **0110 exists in a different shape** (claim columns on `growth_outreach`, three-argument functions) than the two-argument functions the app calls.
- **0111 and 0113 constraints differ**, and thirteen functions from 0078, 0083, 0084 and 0100-0103 have different bodies.
- **0114 was not applied** (no `lead_dossiers`, no briefing jobs).
- `career_goals` still grants table privileges to `anon` from the original 0045; this removes them.

None of the affected tables hold rows yet, so nothing has to be migrated.

## Run, in order, in the Supabase SQL editor

1. `01_reconcile_to_repo.sql` — one transaction. Removes the variant objects, applies the repository's own 0105, 0110, 0111, 0112 and 0113, re-asserts the repository definitions of the other functions, and tightens `career_goals`.
2. `02_apply_0114.sql` — lead qualification and the briefing jobs (briefing email stays off unless `BRIEFING_SEND=1`).

Tested on a local database made to look like the live one (repository up to 0104 plus the variant objects found): after both scripts, 397 tables and functions are identical to a fresh build of the repository. After running them on the live project, re-run the catalog comparison to confirm there is no difference left.
