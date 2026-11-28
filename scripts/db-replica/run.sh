#!/usr/bin/env bash
# Local replica test for author-RPC migrations. Never touches production: it starts a throwaway PostgreSQL 16 cluster.
#
#   scripts/db-replica/run.sh [migration.sql ...]
#
# 1. schema stubs + production rollback snapshot (today's 9 functions) + fake seed data
# 2. BASE=<file>[,<file>]  migrations applied before the "before" capture (optional)
# 3. checks.sql → before; apply each argument in its own transaction; checks.sql → after
# 4. compare.mjs: rows must be identical apart from keys listed in ALLOW=<key>[,<key>]; ACLs must be identical
# 5. POST=<file.sql> runs last with ON_ERROR_STOP (optional extra assertions)
# OUT_DIR=<dir> keeps before.txt / after.txt for inspection
set -euo pipefail

PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
PORT=${PORT:-54329}
TMP=$(mktemp -d)
RUN_AS=()
if [ "$(id -u)" = "0" ]; then # initdb/postgres refuse to run as root
  chown postgres "$TMP"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

"${RUN_AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust --no-locale -E UTF8 >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/server.log" -w start >/dev/null

export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$TMP" -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -f "$HERE/schema.sql"
"${PSQL[@]}" -1 -f "$ROOT/supabase/rollback/20261128_author_rpcs_before.sql"
"${PSQL[@]}" -f "$HERE/seed.sql"

IFS=',' read -ra BASES <<< "${BASE:-}"
for f in "${BASES[@]}"; do
  [ -n "$f" ] && "${PSQL[@]}" -1 -f "$ROOT/$f"
done

"${PSQL[@]}" -At -f "$HERE/checks.sql" > "$TMP/before.txt"
for f in "$@"; do
  "${PSQL[@]}" -1 -f "$f"
done
"${PSQL[@]}" -At -f "$HERE/checks.sql" > "$TMP/after.txt"

if [ -n "${OUT_DIR:-}" ]; then cp "$TMP/before.txt" "$TMP/after.txt" "$OUT_DIR/"; fi
ALLOW="${ALLOW:-}" node "$HERE/compare.mjs" "$TMP/before.txt" "$TMP/after.txt"

if [ -n "${POST:-}" ]; then
  "${PSQL[@]}" -f "$POST"
  echo "POST PASS"
fi
