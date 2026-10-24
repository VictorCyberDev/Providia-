# Generated-artifact contract

Two tracked files are build outputs, not hand-edited source:

| File | Generator | Inputs |
| --- | --- | --- |
| `src/data/opportunities.ts` | `scripts/build-opportunities.mjs` | `content/opportunities/*.json`, the current date, and (unless `--no-db`) the `collected_opportunities` table |
| `src/data/rates.json` | `scripts/rates.mjs` | external exchange-rate source |

They stay tracked so a fresh checkout can typecheck and lint. Their committed contents are a snapshot and can be stale: the opportunity catalogue embeds "today" and drops listings whose deadline has passed, so a committed copy goes out of date within days.

## Rules

1. Any test that reads the catalogue must run against a regenerated one. Use `npm run test:unit`, which runs `npm run catalogue` (`--no-db`, so no network or secrets needed) and then the `unit` Playwright project. Running `npx playwright test --project=unit` directly on a stale checkout can fail the three catalogue-identity tests; that is the generator contract, not a product defect.
2. CI builds before running Playwright (`prebuild` regenerates both files), so CI is already deterministic.
3. `npm run catalogue` and `npm run build` leave the tracked files modified. Do not commit that diff as part of unrelated work; a catalogue refresh is its own commit.
4. Production builds use the database-backed catalogue (`prebuild`, no `--no-db`). Tests must not assume the production row count; they assert structure (identity, uniqueness), not inventory size.

Context: measured in R0.1 (see `BACKLOG.md`), 163 of 166 unit tests passed on `05e107d` with its committed catalogue and 166 of 166 after regeneration. On this branch, 185 of 188 passed on a bare checkout and 188 of 188 after `npm run catalogue`.
