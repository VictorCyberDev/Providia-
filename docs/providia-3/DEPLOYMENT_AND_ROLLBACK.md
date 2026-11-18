# Deployment and rollback

Do not deploy red exact-head CI. Rebase on production; review schema/env deltas; run typecheck, lint, build, unit, integration, accessibility, and responsive E2E; apply compatible staging migrations; verify relevant auth/payment/catalogue/privacy boundaries; deploy once; smoke critical journeys; verify telemetry.

M00 changes are additive/code-only with no migration. Rollback is a revert of the M00 merge. Preserve database compatibility.
