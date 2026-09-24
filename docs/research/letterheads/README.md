# Letterhead research: Nigerian universities and polytechnics

One JSON file per geopolitical zone. Each record is an institution with its official name, acronym,
type, state, address, official contact details, website, crest image URL, motto (only when seen on a
source), brand colours, the source URLs it was checked against, and reviewer notes.

Scope: every federal and state university per state, plus at least two polytechnics per state
(federal first, then state, then a private NBTE-accredited one only where needed).

Sources: two per institution — a list/regulator page (NUC, NBTE, Wikipedia, SSANU zone lists,
official news of NUC approvals) and the institution's own website.

Build the app data with:

    node scripts/build-letterheads.mjs docs/research/letterheads

Records with fewer than two sources are skipped and listed by the script. Manual corrections live in
`OVERRIDES` inside the script so a re-run keeps them.

Known gaps (Sep 2026): Cross River, Lagos and Sokoto have one verified polytechnic each; a few new
universities have no website yet (monogram crest); many addresses are town-level only. Re-check yearly.
