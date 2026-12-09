#!/usr/bin/env bash
# Applies every migration to a throwaway Postgres (with PostGIS) and runs the invariant tests.
# Usage: DATABASE_URL=postgres://... scripts/test-db.sh   (the database is dropped and recreated)
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to a disposable Postgres server database}"
ADMIN_URL="${DATABASE_URL%/*}/postgres"
DB_NAME="${DATABASE_URL##*/}"
psql "$ADMIN_URL" -qc "drop database if exists \"$DB_NAME\"" -c "create database \"$DB_NAME\""
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f supabase/tests/local-auth-stub.sql
for f in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
for t in supabase/tests/*.test.sql; do
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$t"
done
