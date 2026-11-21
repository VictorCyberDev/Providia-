# Providia 3.0 — session continuation, 21 November 2026

## Exact checkout and release state
- Repo: `VictorCyberDev/Providia-`, default: `claude/modest-pascal-y5o1bu`.
- Production Vercel READY deployment `dpl_HkVYaEnutsTL4S5T7EFo71tJ94XY` at `providia.app`, SHA `14b7d43c2c167edb3bb89a62c34823472ab053d5` (no deployment changed).
- Baseline integration PR #34 draft and unmerged at observed SHA `588888b316be5ba2aa65cf7021916dfe9abddf92`.
- Stacked M04 branch: `providia-3/m04-country-confirmation-20261121` (based exactly on the PR #34 SHA). Last implementation commit `620021fce14cdf58acf34dd0274539b643610446`.
- GitHub Actions checks for PR #34 SHA `44725615688` and `44725615623` failed before test steps (`steps=null` and `logs_url=null`). The tests did NOT execute successfully; don't buy extra Actions quota or call them green.
- This environment's shell cannot resolve `github.com`, so no private checkout, npm install, Playwright, typecheck, lint, or build run. No fake PASS.
- Supabase read-only: `profiles.country` is NOT NULL text but may not enforce nonempty ISO country or affirmative confirmation. No migration changed.

## Actual code changes
1. `src/components/auth/screens/SignupDetails.tsx`: email flow requires a manually selected/confirmed country before moving to the checks; preserves typed data, opens existing accessible CountrySheet, and displays a required-field explanation/error.
2. `src/components/auth/screens/SignupStart.tsx`: primary Google signup entry is gated until country is explicitly chosen; keeps email option and existing country picker.
3. `docs/providia-3/PRESERVE_EXTEND_FIX_REMOVE_MATRIX.md`: exact source, migration, release and preservation decisions.
4. This `docs/providia-3/SESSION_HANDOFF_M04_20261121.md`: source and release continuity.

## Not yet accepted (do not deploy)
- Google login/redirect/new-account handling from `finishGoogleSignIn` and provider callback still permits account creation without confirmed country. Build explicit resumable OAuth country completion, server-side ISO-country confirmation, and legacy-user non-destructive recovery.
- The email UI guard is not a backend account-creation guard. `completeSignup` and server-side profile persistence require validation.
- Country value meaning is residence/study, not nationality; do not guess it from IP.
- Authenticated mobile/keyboard/reduced motion, guardian, consent-withdrawal, rate-limit and reload tests NOT RUN. Add tests and run offline/on a trusted full checkout.
- All other M00–M15 milestones remain open under `MILESTONE_REGISTER.md`; M06 zero completions, 100 net-new courses zero verified live in this session; do not invent outcomes.

## Exact next executable actions
1. Fetch current PR #34 and this branch before any merge. Avoid #30/#31 migration collisions.
2. Trace Supabase OAuth callbacks and account persistence and implement country-required server boundary plus explicit OAuth completion without bypassing sign-in for legacy users.
3. Add Playwright email/IP/Google/legacy paths, unit country ISO validation, and authenticated server persistence tests.
4. Run `npm ci && npm run typecheck && npm run lint && npm run build` then the full test matrix in `docs/providia-3/TEST_AND_ACCEPTANCE_MATRIX.md`.
5. Continue M06 first authenticated lesson→checkpoint→assessment→project→completion and individual existing-course inventory; do not auto-publish the 100 titles before research/content/QA.
6. Complete three design directions and seek founder's specific visual approval; continue independent paths while waiting.
7. Release only after exact-head tested staging/rollback and authorized production verification. Keep PR #34 draft until cleared.

## Continuation instruction
Resume the existing M00–M15 mandate on the two named branches. Preserve all staged and deployed modules, reconcile current heads, progress independent work, and log actual evidence per milestone. Never treat this handoff as a completed milestone.
