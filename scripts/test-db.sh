#!/usr/bin/env bash
# Runs the database tests (migrations, RLS, two-user isolation) against a throwaway
# local PostgreSQL with a Supabase-like stub. No Supabase project or real data is used.
#
# If TEST_DATABASE_URL is already set, it is used as-is (it must already contain the
# stub + migrations). Otherwise a temporary cluster is created and destroyed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  exec npx vitest run --project db
fi

BIN="$(pg_config --bindir 2>/dev/null || true)"
if [[ -z "$BIN" || ! -x "$BIN/initdb" ]]; then
  BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
fi
if [[ -z "$BIN" || ! -x "$BIN/initdb" ]]; then
  echo "test-db: PostgreSQL server binaries not found; skipping database tests." >&2
  echo "test-db: set TEST_DATABASE_URL or install PostgreSQL to run them." >&2
  if [[ "${REQUIRE_DB_TESTS:-}" == "1" ]]; then exit 1; fi
  exit 0
fi

RUN=()
if [[ "$(id -u)" == "0" ]]; then RUN=(runuser -u postgres --); fi

DATA="$(mktemp -d)"
chmod 777 "$DATA"
PORT="${TEST_DB_PORT:-54329}"
cleanup() {
  "${RUN[@]}" "$BIN/pg_ctl" -D "$DATA/pg" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$DATA"
}
trap cleanup EXIT

"${RUN[@]}" "$BIN/initdb" -D "$DATA/pg" -U postgres --auth=trust >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$DATA/pg" -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" -w start >/dev/null

PSQL=(psql -v ON_ERROR_STOP=1 -q -h 127.0.0.1 -p "$PORT" -U postgres -d postgres)
"${PSQL[@]}" -f "$ROOT/tests/db/supabase-stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "test-db: applying $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

TEST_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres" npx vitest run --project db
