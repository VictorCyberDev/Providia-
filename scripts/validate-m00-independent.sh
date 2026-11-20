#!/usr/bin/env bash
# Exact-checkout, independent M00 acceptance harness. NEVER invokes GitHub Actions
# or production migrations. Run only on a trusted computer with an authorized
# repository checkout, Node 22, dependencies and Playwright Chromium available.
# Example: EXPECTED_SHA="$(git rev-parse HEAD)" bash scripts/validate-m00-independent.sh
set -Eeuo pipefail

if [[ ! -f package-lock.json || ! -f playwright.config.ts || ! -d supabase/migrations ]]; then
  echo "ERROR: run at the verified Providia repository root" >&2; exit 2
fi
HEAD_SHA="$(git rev-parse HEAD)"
if [[ -n "${EXPECTED_SHA:-}" && "$HEAD_SHA" != "$EXPECTED_SHA" ]]; then
  echo "ERROR: exact-head mismatch ($HEAD_SHA); expected $EXPECTED_SHA" >&2; exit 2
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "ERROR: repository is dirty before validation" >&2; exit 2
fi
if [[ "$(node --version)" != v22.* ]]; then
  echo "ERROR: Node 22 required, found $(node --version)" >&2; exit 2
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="validation/m00-${HEAD_SHA:0:12}-$STAMP"
mkdir -p "$OUT"
STEP="setup"
printf '%s\n' "$HEAD_SHA" > "$OUT/commit.sha"
printf '%s\n' "$(node --version)" > "$OUT/node-version.txt"
printf '%s\n' "$(npm --version)" > "$OUT/npm-version.txt"
PASS=0
on_exit() {
  code=$?
  if [[ -n "${NEXT_PID:-}" ]]; then kill "$NEXT_PID" >/dev/null 2>&1 || true; fi
  if (( code == 0 )); then
    printf 'PASS: %s at %s (source head %s)\n' "$STEP" "$STAMP" "$HEAD_SHA" | tee "$OUT/result.txt"
  else
    printf 'FAIL/INCOMPLETE: %s exit=%s at %s (source head %s)\n' "$STEP" "$code" "$STAMP" "$HEAD_SHA" | tee "$OUT/result.txt"
  fi
}
trap on_exit EXIT

export NEXT_PUBLIC_DEMO_MODE=1 NEXT_TELEMETRY_DISABLED=1
export LEARN_FIXTURE_DIR=tests/fixtures/courses
STEP="npm ci"; npm ci 2>&1 | tee "$OUT/npm-ci.log"
STEP="global university generator"; node scripts/build-global-institutions.mjs 2>&1 | tee "$OUT/universities.log"
STEP="generation clean"; git diff --exit-code -- src/data/institutions-global.ts 2>&1 | tee "$OUT/generator-diff.log"
STEP="global letterhead integrity"; node --test tests/global-letterheads.test.mjs 2>&1 | tee "$OUT/letterheads.log"
STEP="typecheck"; npm run typecheck 2>&1 | tee "$OUT/typecheck.log"
STEP="lint"; npm run lint 2>&1 | tee "$OUT/lint.log"
STEP="production build"; npm run build 2>&1 | tee "$OUT/build.log"

# Next's server-only sentinel must be overridden only in this disposable
# node_modules test checkout to allow direct Node unit imports (same as CI).
mkdir -p node_modules/server-only
printf '%s\n' '{"name":"server-only","version":"0.0.0","main":"index.js"}' > node_modules/server-only/package.json
printf '%s\n' '// Unit-test shim, never shipped' > node_modules/server-only/index.js

STEP="start production build"; npm run start > "$OUT/next-server.log" 2>&1 &
NEXT_PID=$!
for n in $(seq 1 60); do
  if curl --silent --fail http://127.0.0.1:3000/privacy >/dev/null; then break; fi
  if [[ "$n" == 60 ]]; then
    echo "ERROR: Next production server did not start" >&2; exit 1
  fi
  sleep 1
done

export PW_BASE_URL=http://127.0.0.1:3000 PW_PROD=1
STEP="unit + desktop + mobile Playwright (includes accessibility and continuity)"
npx playwright test --project=unit --project=desktop --project=mobile-chromium --workers=4 2>&1 | tee "$OUT/playwright.log"

# Optional, explicit scratch-only Postgres rehearsal; never assume any database
# named by PGHOST/PGPORT is safe to mutate or drop.
if [[ "${RUN_SCRATCH_SQL_REHEARSAL:-0}" == "1" ]]; then
  if [[ "${REHEARSAL_DB:-}" != m00_rehearsal_* ]] ||
     [[ "${PGHOST:-}" != "/tmp" && "${PGHOST:-}" != "127.0.0.1" && "${PGHOST:-}" != "localhost" ]]; then
    echo "ERROR: local scratch DB and REHEARSAL_DB=m00_rehearsal_* required" >&2; exit 2
  fi
  STEP="scratch SQL migration and contract rehearsal"
  bash scripts/rehearse-migrations.sh 2>&1 | tee "$OUT/sql-rehearsal.log"
else
  printf '%s\n' "NOT RUN: SQL migration rehearsal (requires independent local scratch PostgreSQL and explicit opt-in)" > "$OUT/sql-rehearsal.txt"
fi
STEP="code checks complete: authenticated account + external-provider commissioning still outstanding"
