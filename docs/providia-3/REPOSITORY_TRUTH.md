# Repository truth

Reconciled 2026-11-18.

- Private repo: `VictorCyberDev/Providia-`
- Default/production branch: `claude/modest-pascal-y5o1bu`
- Audited production head: `74fa000b609580a5f68466d06c01e850498e1b49`
- Branch protection: disabled; required checks: none.
- M00 branch: `providia-3/m00-truth-and-critical-fixes-20261118`

## PR truth

| PR | State | Acceptance truth |
|---|---|---|
| #33 Live Supabase Explore | Merged | Merged with red CI. Follow-up fixed project selection, then exposed 57 failures. Not production-accepted. |
| #32 collector extraction | Open | Typecheck passed; lint stopped the old run. Rebase and full validation required. |
| #31 Ambassador OS | Draft | Provider, payment, policy, migration, and production gates remain. |
| #30 Growth OS/Fit Check | Draft | Not live; acceptance remains. |
| #29 Send clarity | Draft | Provider/sender and click-through remain. |
| #28 completion evaluator | Draft / different base | Partial; state-machine integration missing. |

Run `44294624714`: install, typecheck, lint, build, and production start passed; Playwright failed 57 tests. No further production merge is accepted until exact-head CI is green.
