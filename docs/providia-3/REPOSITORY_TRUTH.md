# Repository truth

Reconciled 2026-11-19.

- Private repo: `VictorCyberDev/Providia-`
- Default/production branch: `claude/modest-pascal-y5o1bu`
- Audited production head: `74fa000b609580a5f68466d06c01e850498e1b49`
- Branch protection: disabled; required checks: none.
- Providia 3 branch: `providia-3/m00-truth-and-critical-fixes-20261118`
- Active PR: #34 (draft, mergeable). Production is unchanged.

## PR reconciliation

| PR | State on 2026-11-19 | Reuse decision |
|---|---|---|
| #33 Live Supabase Explore | MERGED | Production baseline. Its live catalogue path is preserved and tested through PR #34. |
| #32 collector extraction | OPEN, non-mergeable | The official-page structured metadata recovery was reviewed and selectively integrated into PR #34 with dedicated unit coverage. The stale branch is not merged. |
| #31 Ambassador OS | DRAFT, non-mergeable | Review source only. It overlaps current ambassador migrations and uses conflicting migration numbers; no blind merge. |
| #30 Growth OS/Fit Check | DRAFT, non-mergeable | Review source only. Fit Check and growth changes require current-base reconciliation and separate production acceptance. |
| #29 Send clarity | DRAFT | Provider/sender and click-through evidence remain external gates. |
| #28 completion evaluator | DRAFT / different base | Partial; state-machine integration remains unresolved. |
| #34 Providia 3 M00 | DRAFT, mergeable | Active integration branch. No merge/deploy until exact-head CI and release gates pass. |

## CI progression

- Production run `44294624714`: 57 Playwright failures.
- PR #34 run `44309386080`: 20 failures.
- PR #34 run `44471576864`: 7 failures.
- PR #34 run `44476644287`: 2 migration-contract false negatives; 2,980 expected, 43 skipped, 0 flaky.
- The two remaining contracts were corrected without weakening ACL or search-path assertions.
- Current exact-head validation is pending. Do not treat an earlier green run as acceptance for a later commit.

## Integrated critical fixes

- Readiness percentages are bounded and no longer double-multiplied.
- Application Passport has a distinct private route.
- Navigation, onboarding, Learn reader, discovery schema, mobile accessibility, and partner migration contracts are reconciled.
- Official scholarship pages can contribute allowlisted meta/JSON-LD facts when visible body content is client-rendered; arbitrary scripts and malformed JSON-LD are excluded.
