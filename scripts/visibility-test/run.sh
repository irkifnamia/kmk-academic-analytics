#!/usr/bin/env bash
# Role tests for who can see which results (lib/students.ts resultScope / studentScope, lib/unit.ts loadStudents,
# lib/excellence.ts Kecemerlangan rows and downloads).
# Needs node 22+ and psql pointed (PGHOST / PGPORT / PGUSER) at an EMPTY scratch database named in PGDATABASE.
# It loads db/schema.sql, db/seed.sql and made-up students from data.sql. Never point it at the real database.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../.." && pwd)"
work="$(mktemp -d)"; mkdir -p "$work/lib"
for f in students unit excellence awards multi committees sessionName trend journey pngs pngsTab statusScope glam; do
  grep -v '^import "server-only";' "$repo/lib/$f.ts" | sed -E 's#from "\./(db|students|session|unit|awards|multi|excellence)"#from "./\1.ts"#' > "$work/lib/$f.ts"
done
mkdir -p "$work/lib/tanya"
for f in check tables; do
  sed -E 's#from "\.\./(session|students|db)"#from "../\1.ts"#; s#from "\./check"#from "./check.ts"#' "$repo/lib/tanya/$f.ts" > "$work/lib/tanya/$f.ts"
done
cp "$here/stubs/db.ts" "$here/stubs/session.ts" "$work/lib/"
cp "$here/test.ts" "$here/tanya-test.ts" "$work/"
for s in "$repo/db/schema.sql" "$repo/db/seed.sql" "$here/data.sql" "$repo/db/migrations/2026-12-12-demo-session.sql"; do psql -q -v ON_ERROR_STOP=1 -f "$s" >/dev/null; done
# Running the rename a second time must change nothing.
psql -q -v ON_ERROR_STOP=1 -f "$repo/db/migrations/2026-12-12-demo-session.sql" >/dev/null 2>&1
node "$work/tanya-test.ts"
node "$work/test.ts"
# Demo matric numbers: every demo student moves to "D-..." with all their rows; nothing is left under the old numbers.
before="$(psql -tAc "select (select count(*) from result where session like '% (demo)') || '/' || (select count(*) from spm_result) || '/' || (select count(*) from student_term)")"
psql -q -v ON_ERROR_STOP=1 -f "$repo/db/migrations/2026-12-12-demo-matric.sql" >/dev/null
psql -q -v ON_ERROR_STOP=1 -f "$repo/db/migrations/2026-12-12-demo-matric.sql" >/dev/null
after="$(psql -tAc "select (select count(*) from result where session like '% (demo)' and matric like 'D-%') || '/' || (select count(*) from spm_result where matric like 'D-%') || '/' || (select count(*) from student_term where matric like 'D-%')")"
left="$(psql -tAc "select count(*) from student where matric not like 'D-%'")"
if [ "$before" = "$after" ] && [ "$left" = "0" ]; then echo "ok   demo matric numbers moved ($after), none left behind"; else echo "FAIL demo matric numbers: before $before, after $after, left $left"; exit 1; fi
