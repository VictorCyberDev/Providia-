#!/usr/bin/env bash
# Builds paste-ready SQL for the Supabase SQL editor from the migrations that are not applied to the hosted project yet.
# Each migration is wrapped in its own transaction and followed by its row in supabase_migrations.schema_migrations, so the migration history stays
# truthful. Files are grouped into chunks of about 70 KB; run them in order (01, 02, ...). Usage: scripts/build-pending-sql.sh 0045
set -euo pipefail
FROM=${1:-0045}
OUT=supabase/pending-apply
rm -f "$OUT"/*.sql
n=1; size=0; i=0
chunk() { printf '%s/%02d_pending.sql' "$OUT" "$n"; }
for f in supabase/migrations/*.sql; do
  b=$(basename "$f" .sql); num=${b%%_*}
  [ "$((10#$num))" -ge "$((10#$FROM))" ] || continue
  [ "$num" = "0036" ] && continue   # recurring billing is held back on purpose (see docs/BILLING_RECURRING.md)
  fsize=$(wc -c < "$f")
  if [ "$size" -gt 0 ] && [ $((size + fsize)) -gt 70000 ]; then n=$((n + 1)); size=0; fi
  i=$((i + 1))
  version=$(printf '202610270%05d' "$i")
  {
    printf -- '-- ===== %s =====\nbegin;\n' "$b"
    cat "$f"
    printf "\ninsert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s') on conflict do nothing;\ncommit;\n\n" "$version" "$b"
  } >> "$(chunk)"
  size=$((size + fsize))
done
ls -l "$OUT"
