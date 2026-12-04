# Repository truth

Reconciled 2026-11-19.

- Private repo: `VictorCyberDev/Providia-`
- Default/production branch: `claude/modest-pascal-y5o1bu`
- **Current production head and deployed SHA verified through Vercel**: `045aab241b21feb3f1ec5d6e43f6a6f78594ed7d` (PR #37; 19 Nov 2026). Production deployment `dpl_FmEMXFHCigUEtfh9gEc8YFeVyZTf`, READY and aliased to providia.app.
- Branch protection: disabled; required checks: none.
- Providia 3 branch: `providia-3/m00-truth-and-critical-fixes-20261118`
- Active PR: #34 (draft, mergeable as of c9858734; unmerged). M00 fixes are not deployed. GitHub Actions exact-head execution has not succeeded.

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

## Production database read-only audit (19 Nov 2026)

Supabase project `lspjcibznfeqvwoqpquz` reports 137 applied migrations. 260 registered accounts; 253 free and seven Plus-designated profiles (six `trial`, one `admin`), with one currently active Plus window. **Plus-designated does not mean seven paying customers.** The payments table has one successful NGN record totaling 550000 minor units (₦5,500), which is not independent proof of full payment reconciliation. 117 live and 78 expired collected opportunity records; 41 of 117 live entries have `lastVerified` older than 21 days. All 117 list HTTPS official URLs and two sources, but zero have an explicit `verification.officialSource.status=confirmed` in their live record. Do not promote them to source-verified on this evidence alone. 16 Learn enrollments, 19 learning sessions, one recorded lesson completion, zero assessment attempts, zero course completions. Authenticated server `applications` has zero rows, but the browser workspace currently persists local applications, so zero database rows **does not prove zero user-created applications**. 37 paused vs four completed growth runs, 6,960 analytics events and 784 distinct visitor tokens over 30 days. Tokens are not necessarily unique users.

## New M00 engineering changes (branch only)

- Live opportunity catalogue now reaches `/app/applications`, `/app/applications/[id]`, and `/app/applications/[id]/statement`, resolving live-only saved records across all three workflows and keeping legacy editorial fallbacks.
- An unavailable opportunity no longer provides a fabricated `example.org` application portal; portal actions are guarded.
- SQL security-contract tests now recognize protected trigger functions and valid PostgreSQL search path syntax. Mobile currency picker prevents interaction before hydration; Playwright now asserts hydration.
- New regression file `tests/unit/workspace-runtime-resolution.spec.ts`; these changes are implemented but **not yet verified by successful exact-head CI**.

## Integrated critical fixes

- Readiness percentages are bounded and no longer double-multiplied.
- Application Passport has a distinct private route.
- Navigation, onboarding, Learn reader, discovery schema, mobile accessibility, and partner migration contracts are reconciled.
- Official scholarship pages can contribute allowlisted meta/JSON-LD facts when visible body content is client-rendered; arbitrary scripts and malformed JSON-LD are excluded.
