// Tanya data tests: the SQL checker, and that each role's WITH-tables show only what that role may see.
// Run with scripts/visibility-test/run.sh (made-up data only).
import { execFileSync } from "node:child_process";
import { checkSql, checkAggregateSql, cleanError, PERSON_SQL } from "./lib/tanya/check.ts";
import { scopedTables, wrapQuery } from "./lib/tanya/tables.ts";
import { q } from "./lib/db.ts";
import type { User, Role } from "./lib/session.ts";

let passes = 0, fails = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++; else fails++;
  console.log(`${ok ? "ok  " : "FAIL"} tanya: ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
}

const mk = (id: number, code: string, role: Role, unit: string | null, jabatan: string | null = null): User =>
  ({ id, code, name: code, role, unit, jabatan, password_is_initial: false, committees: [] });
const U = {
  ADM: mk(1, "ADM", "admin", "MATEMATIK", "MATEMATIK"),
  SMA: mk(2, "SMA", "lecturer", "MATEMATIK", "MATEMATIK"),
  KUM: mk(5, "KUM", "ketua_unit", "MATEMATIK", "MATEMATIK"),
  KUK: mk(6, "KUK", "ketua_unit", "KIMIA", "SAINS"),
  KJM: mk(7, "KJM", "ketua_jabatan", "MATEMATIK", "MATEMATIK"),
  MGT: mk(8, "MGT", "management", null, null),
  AKS: mk(11, "AKS", "akses_pelajar", null, null),
};

// The checker
const ok = (s: string) => checkSql(s, ["public", "neon_auth"]).ok;
check("plain select passes", ok("select subjek, count(*) from keputusan group by subjek"), true);
check("with and window functions pass", ok("with a as (select gred, count(*) n from keputusan group by gred) select gred, round(100.0*n/sum(n) over (), 1) as peratus from a order by gred;"), true);
check("text inside quotes is not read as code", ok("select count(*) from keputusan where subjek = 'drop pg_sleep(1)'"), true);
for (const [why, s] of [
  ["two statements", "select 1; select 2"], ["comment", "select 1 -- x"], ["block comment", "select /* x */ 1"],
  ["double quotes", 'select "no_matrik" from keputusan'], ["dollar quoting", "select $$x$$"], ["backslash", "select E'\\x'"],
  ["insert", "insert into keputusan values (1)"], ["update in a with", "with a as (update staff set name = 'x' returning 1) select * from a"],
  ["pg_sleep", "select pg_sleep(5)"], ["pg_ catalog", "select * from pg_user"], ["set_config", "select set_config('search_path','public',true)"],
  ["current_setting", "select current_setting('x')"], ["schema name", "select * from public.staff"], ["other schema", "select * from neon_auth.users"],
  ["information_schema", "select * from information_schema.tables"], ["table x", "table staff"], ["select into", "select 1 into t"],
  ["for update", "select * from keputusan for update"], ["unknown function", "select lo_import('/etc/passwd')"], ["dblink", "select dblink('x','y')"],
  ["not a select", "explain select 1"], ["unbalanced quote", "select 'x"], ["empty", " ; "],
] as const) check(`blocks ${why}`, ok(s), false);
check("checker keeps the query without its last ;", checkSql("select 1 ;") , { ok: true, sql: "select 1" });

const agg = (s: string) => checkAggregateSql(s).ok;
check("report allowed on totals", agg("select subjek, count(*) as bil, round(avg(ng), 2) as purata from keputusan group by subjek"), true);
check("report allowed on counted students", agg("select gred, count(distinct no_matrik) as bil from keputusan group by gred"), true);
check("report refused on a list of students", agg("select no_matrik, gred from keputusan"), false);
check("report refused on lecturer names", agg("select nama_pensyarah, count(*) from pengajaran group by nama_pensyarah"), false);
check("report refused on select *", agg("select * from keputusan"), false);
check("report refused on k.*", agg("select k.* from keputusan k"), false);
check("report refused on string_agg", agg("select string_agg(nama_pelajar, ',') from keputusan"), false);
check("report refused on row casts", agg("select k::text from keputusan k"), false);
check("error shows names, hides values", cleanError('column "nama" does not exist; value "S1 ALI" bad, \'secret\'', "42703"), 'column "nama" does not exist; value "…" bad, \'…\'');
check("error hides quoted text for data errors", cleanError('invalid input syntax for type integer: "ALI"', "22P02"), 'invalid input syntax for type integer: "…"');

// Who the AI's query may see, per role. Runs the way lib/tanya/run.ts runs it: read only, no schema on the search path.
const lit = (v: unknown): string => typeof v === "boolean" || typeof v === "number" ? String(v) : v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`;
function run(u: User, sql: string, demo = true): number | string {
  const { cte, params } = scopedTables(u, demo);
  const text = `begin transaction read only;\nset local search_path to tanya_tiada;\nset client_min_messages=warning;\n` +
    `PREPARE x AS select count(*) from (${wrapQuery(cte, sql, 1000)}) t;\nEXECUTE x(${params.map(lit).join(", ")});\nrollback;`;
  try {
    const out = execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: text, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
    return Number(out.trim().split("\n").filter((l) => /^\d+$/.test(l)).pop());
  } catch (e) {
    return String((e as { stderr?: string }).stderr ?? e).split("\n")[0];
  }
}
const seen = (sql: string, demo = true) => Object.fromEntries(Object.entries(U).map(([k, u]) => [k, run(u, sql, demo)]));
check("pensyarah: lecturer self, KU unit, KJ jabatan, admin and Pengurusan all, Akses Pelajar none",
  seen("select kod_pensyarah from pensyarah"), { ADM: 10, SMA: 1, KUM: 6, KUK: 2, KJM: 6, MGT: 10, AKS: 0 });
check("pengajaran follows the same rule",
  seen("select kod_pensyarah from pengajaran"), { ADM: 12, SMA: 2, KUM: 4, KUK: 6, KJM: 4, MGT: 12, AKS: 0 });
check("student results open to every role (demo session)",
  seen("select no_matrik from keputusan"), { ADM: 48, SMA: 48, KUM: 48, KUK: 48, KJM: 48, MGT: 48, AKS: 48 });
check("demo session hidden from anyone who may not see it", seen("select 1 from keputusan union all select 1 from pengajaran union all select 1 from pngs", false),
  { ADM: 0, SMA: 0, KUM: 0, KUK: 0, KJM: 0, MGT: 0, AKS: 0 });
check("every table can be read", ["keputusan", "pngs", "diagnostik", "tov", "pelajar", "pengajaran", "pensyarah", "penanda_aras", "subjek", "skala_gred", "sesi"]
  .map((t) => typeof run(U.ADM, `select count(*) from ${t}`)), Array(11).fill("number"));
check("real tables cannot be reached by name", typeof run(U.SMA, "select code from staff"), "string");
check("nothing can be written", typeof run(U.ADM, "select count(*) from keputusan where nextval('staff_id_seq') > 0"), "string");

// Names and matric numbers are spotted in questions and report tables
const hit = async (t: string[]) => ((await q<{ c: string }>(PERSON_SQL, [t]))[0]?.c ?? null);
check("lecturer name spotted", await hit(["Berapa kelas LECT SM A?"]), "Berapa kelas LECT SM A?");
check("lecturer code spotted as a word", await hit(["kelas SMA"]), "kelas SMA");
check("lecturer code inside a word ignored", await hit(["SMAP"]), null);
check("subject codes and site terms ignored", await hit(["Peratus lulus SM dan PSPM", "TOV SES"]), null);
check("admin account ignored", await hit(["ADMIN"]), null);
check("plain question passes", await hit(["Berapa pelajar lulus semua subjek?"]), null);

console.log(`\n${passes} passed, ${fails} failed (Tanya data)`);
process.exit(fails ? 1 : 0);
