# Preserve / extend / fix / remove matrix

| Workstream | Decision | Evidence / action |
|---|---|---|
| PR #33 live opportunity catalogue | Preserve | Merged; production has 170 rows in the public verified catalogue. |
| PR #36 global institution directory | Preserve | Merged; retain identity matching and neutral document preparation. Do not imply official stationery authorization. |
| PR #37 editorial guides and deadline hub | Preserve | Merged; keep source-backed content and verified-deadline constraints. |
| PR #38 global acquisition sprint | Preserve | Merged; keep global coverage and free referee tool. |
| PR #34 M00 integration | Preserve, then rebase | Keep MCP runtime, collector trust/quarantine, saved-application continuity, expiry/readiness guards, navigation/Learn repairs and docs. Do not merge stale branch until conflicts and migrations are reconciled. |
| PR #28 growth recovery runner | Review / extend | Separate base branch; compare against PR #30 and current Growth OS before any cherry-pick. |
| PR #29 send-eligibility UX | Preserve logic / integrate selectively | Its UI guard overlaps PR #30 GrowthPages changes. Keep the eligibility rule, avoid duplicate UI. |
| PR #30 Growth OS / Fit Check | Review / fix | Broad branch with migration collisions. Re-sequence migrations and validate idempotency before integration. |
| PR #31 Ambassador OS | Review / fix | Preserve useful operations logic, but do not merge duplicate 0138/0139 migrations. |
| PR #32 structured collector | Preserve selectively | Structured page text extraction and its tests are already present in PR #34. Do not duplicate. |
| PR #35 Brevo batch importer | Fix / keep dry-run | Original logic lacked positive opt-in. Now requires verified email, `digest.on=true`, consent version/timestamp, exact list name and operator acknowledgement that list automations are disabled. Never run APPLY without explicit approval. |
| PR #39 global document drafts | Preserve / keep fail-closed | Neutral preparation drafts are not official letterheads. International stationery remains blocked until documented permission exists. |
| PR #54–56 SEO/catalogue stack | Preserve / verify | Keep stacked dependency order; rerun exact-head CI after the trigger-only allowlist fix. Do not deploy from a preview branch. |
| PR #57 public catalogue trust gate | Rebase / verify | Current lint errors are in baseline files outside its diff. Rebase onto the current stack before assessing. |
| Country confirmation (M04) | Extend / verify | New branch adds explicit confirmation, scoped RPC and legacy-account notice. Migration and tests must pass before release. |
| Private/internal schemas with RLS disabled | Preserve pending review | Schemas are not exposed to anon/authenticated. Do not blanket-enable RLS without per-table policies. |
| Public verified catalogue view | Fix least privilege / redesign carefully | Keep the curated public projection; revoke unnecessary DML grants. Do not switch to security-invoker until underlying data access is safely redesigned. |
| Growth automation | Keep paused pending operator setup | Production runs are paused for lack of enabled channel targets. Do not activate unattended publishing. |
| Learning activation | Extend end-to-end | 13 course versions, 20 enrolments, 3 progress rows and zero completions/evidence show a major activation gap. |

## Migration collision register

| Prefix | Competing files / branches | Required action |
|---|---|---|
| 0138 | Default public catalogue; PR #34 collector quarantine; PR #30 growth recovery; PR #31 ambassador notifications | Do not merge as-is. Re-sequence each new migration after the latest tracked production version. |
| 0139 | Default global eligibility; PR #30 growth funnel truth; PR #31 ambassador operations | Reconcile dependencies and use unique monotonic migration versions. |
| 0140 | Default public catalogue/funnel attribution; PR #30 hourly KPI snapshots | Re-sequence and validate on a scratch database. |
| 0143 | SEO acquisition funnel view exists in production, but version not present in migration-history query | Reconcile migration ledger before future db push. |

**Release invariant:** no merge or deployment is considered complete until the exact merged SHA has green CI, migrations have been applied and read back, and production smoke tests have passed.
