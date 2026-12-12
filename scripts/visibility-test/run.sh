#!/usr/bin/env bash
# Role tests for who can see which results (lib/students.ts resultScope / studentScope, lib/unit.ts loadStudents,
# lib/excellence.ts Kecemerlangan rows and downloads).
# Needs node 22+ and psql pointed (PGHOST / PGPORT / PGUSER) at an EMPTY scratch database named in PGDATABASE.
# It loads db/schema.sql, db/seed.sql and made-up students from data.sql. Never point it at the real database.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../.." && pwd)"
work="$(mktemp -d)"; mkdir -p "$work/lib"
for f in students unit excellence awards multi committees; do
  grep -v '^import "server-only";' "$repo/lib/$f.ts" | sed -E 's#from "\./(db|students|session|unit|awards|multi)"#from "./\1.ts"#' > "$work/lib/$f.ts"
done
cp "$here/stubs/db.ts" "$here/stubs/session.ts" "$work/lib/"
cp "$here/test.ts" "$work/test.ts"
for s in "$repo/db/schema.sql" "$repo/db/seed.sql" "$here/data.sql"; do psql -q -v ON_ERROR_STOP=1 -f "$s" >/dev/null; done
node "$work/test.ts"
