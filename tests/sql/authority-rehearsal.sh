#!/usr/bin/env bash
# End-to-end rehearsal of M20-M22 against a migrated database: compiles the REAL newsroom in TypeScript, then pushes every real payload
# through the SQL functions (persist, staleness, edition index, distribution queue) and asserts the outcomes. Everything is rolled back.
#   REHEARSAL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh      # builds the database first
#   REHEARSAL_DB=<db> PGHOST=/tmp PGPORT=5544 PGUSER=postgres tests/sql/authority-rehearsal.sh      # then this
set -euo pipefail
DB=${REHEARSAL_DB:-rehearsal}
OUT=$(mktemp -t authority-rehearsal.XXXXXX.sql)
trap 'rm -f "$OUT"' EXIT
AUTHORITY_EXPORT="$OUT" NEXT_PUBLIC_DEMO_MODE=1 npx playwright test --project=unit tests/unit/authority-export.spec.ts >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$OUT"
