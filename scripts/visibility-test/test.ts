// Role tests for result visibility. Run with scripts/visibility-test/run.sh (made-up data only).
import { resultScope, studentScope } from "./lib/students.ts";
import { loadStudents, parseStudentFilter } from "./lib/unit.ts";
import { q } from "./lib/db.ts";
import { loadPupils, applyFilter, parseFilter as parseExcel, seenResults, namedList, namedNear, exportRows } from "./lib/excellence.ts";
import type { User, Role } from "./lib/session.ts";

const mk = (id: number, code: string, role: Role, unit: string | null, jabatan: string | null = null): User =>
  ({ id, code, name: code, role, unit, jabatan, password_is_initial: false, committees: [] });
const U = {
  ADM: mk(1, "ADM", "admin", "MATEMATIK", "MATEMATIK"),
  SMA: mk(2, "SMA", "lecturer", "MATEMATIK", "MATEMATIK"),
  DMB: mk(3, "DMB", "lecturer", "MATEMATIK", "MATEMATIK"),
  SKA: mk(4, "SKA", "lecturer", "KIMIA", "SAINS"),
  KUM: mk(5, "KUM", "ketua_unit", "MATEMATIK", "MATEMATIK"),
  KUK: mk(6, "KUK", "ketua_unit", "KIMIA", "SAINS"),
  KJM: mk(7, "KJM", "ketua_jabatan", "MATEMATIK", "MATEMATIK"),
  MGT: mk(8, "MGT", "management", null, null),
  NON: mk(9, "NON", "lecturer", "FIZIK", "SAINS"),
  // JK Kecemerlangan member: a lecturer who teaches nothing, but plans for the whole college
  JKX: { ...mk(10, "JKX", "lecturer", "MATEMATIK", "MATEMATIK"), committees: ["kecemerlangan"] },
};
// A Ketua Unit who switched to "Pensyarah" mode is a lecturer for these rules
const KUM_AS_LECT = { ...U.KUM, role: "lecturer" as Role, homeRole: "ketua_unit" as Role };

// Model of the data: class A = S1-S3 (SM SK SP SB), class B = S4-S6 (DM SK SP SB)
const classOf: Record<string, string> = { S1: "A", S2: "A", S3: "A", S4: "B", S5: "B", S6: "B" };
const subjOf = (m: string) => (classOf[m] === "A" ? ["SM", "SK", "SP", "SB"] : ["DM", "SK", "SP", "SB"]);
const unitOf: Record<string, string> = { SM: "MATEMATIK", DM: "MATEMATIK", SK: "KIMIA", SP: "FIZIK", SB: "BIOLOGI" };
const teaching: [string, string, number][] = [["A", "SM", 2], ["B", "DM", 3], ["A", "SK", 4], ["B", "SB", 6], ["A", "SP", 9], ["B", "SK", 4]];
const STUDENTS = Object.keys(classOf);

function expected(u: User): Set<string> {
  const out = new Set<string>();
  for (const m of STUDENTS) for (const s of subjOf(m)) {
    if (["admin", "management", "ketua_jabatan"].includes(u.role) || u.committees.includes("kecemerlangan")) { out.add(`${m}|${s}`); continue; }
    const ownSubject = teaching.some(([, sub, st]) => sub === s && st === u.id);
    const ownStudent = teaching.some(([c, , st]) => c === classOf[m] && st === u.id);
    const unitSub = u.role === "ketua_unit" && unitOf[s] === u.unit;
    if (ownSubject || ownStudent || unitSub) out.add(`${m}|${s}`);
  }
  return out;
}

let fails = 0, passes = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) passes++; else { fails++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`); }
}
const sorted = (s: Iterable<string>) => [...s].sort();

for (const [name, u] of [...Object.entries(U), ["KUM as lecturer", KUM_AS_LECT] as const]) {
  // 1. Result-level rule, both semesters
  const rs = resultScope(u, 1);
  for (const t of [1, 2]) {
    const rows = await q<{ k: string }>(`select v.matric || '|' || v.subject k from v_result v where v.term = ${t} and ${rs.sql}`, rs.params);
    check(`${name} results term ${t}`, sorted(rows.map((r) => r.k)), sorted(expected(u)));
    const diag = await q<{ k: string }>(`select v.matric || '|' || v.subject k from v_diag v where v.term = ${t} and ${rs.sql}`, rs.params);
    const allDiag = await q<{ k: string }>(`select v.matric || '|' || v.subject k from v_diag v where v.term = ${t}`);
    check(`${name} diagnostic term ${t}`, sorted(diag.map((r) => r.k)), sorted(allDiag.map((r) => r.k).filter((k) => expected(u).has(k))));
  }
  // 2. Which students can be listed / opened: at least one visible result
  const ss = studentScope(u, 1);
  const st = await q<{ matric: string }>(`select e.matric from enrolment e where e.term = 2 and ${ss.sql} order by 1`, ss.params);
  check(`${name} students`, st.map((r) => r.matric), [...new Set([...expected(u)].map((k) => k.split("|")[0]))].sort());

  // 3. Unit page student list, term 2, every unit this role may open
  const units = ["admin", "management"].includes(u.role) ? ["MATEMATIK", "KIMIA"] : u.role === "ketua_jabatan" ? ["MATEMATIK"] : [u.unit!];
  for (const unit of units) {
    const scope = { session: "2026/2027", term: 2, unit, sis: "", sub: "", jur: "" };
    const { rows, total } = await loadStudents(scope, parseStudentFilter({}), u);
    const want = sorted([...expected(u)].filter((k) => unitOf[k.split("|")[1]] === unit));
    check(`${name} unit ${unit} rows`, sorted(rows.map((r) => `${r.matric}|${r.subject}`)), want);
    check(`${name} unit ${unit} total`, total, want.length);
    // Combination: category always; full grades only when all four subjects visible
    for (const r of rows) {
      const four = subjOf(r.matric).every((s) => expected(u).has(`${r.matric}|${s}`));
      if (!four && (r.combo_pspm || r.combo_tov)) { fails++; console.log(`FAIL ${name} ${unit} ${r.matric}: full combination leaked`); } else passes++;
      if (four && r.gab_pspm && !r.combo_pspm) { fails++; console.log(`FAIL ${name} ${unit} ${r.matric}: full combination missing`); } else passes++;
    }
  }
}

// 4. Kecemerlangan page and its downloads, for everyone who may open it
const pupils = await loadPupils("2026/2027", 2);
for (const [name, u] of Object.entries(U)) {
  const opens = ["admin", "management", "ketua_jabatan", "ketua_unit"].includes(u.role) || u.committees.includes("kecemerlangan");
  if (!opens) continue;
  const units = u.role === "ketua_unit" ? [u.unit!] : null; // the page's unit scope (boardUnits); KJ narrows by jabatan, not tested here
  const seen = await seenResults("2026/2027", 2, u);
  const exp = expected(u);
  for (const combo of ["", "4A", "3A 1B+"]) for (const basis of ["pspm", "tov"]) {
    const f = parseExcel({ combo, basis });
    const { list, nearShown } = applyFilter(pupils, f, units);
    const rows = namedList(list, f, seen).rows;
    const nearRows = namedNear(nearShown, seen);
    const all = [...rows.map((p) => ({ p, inList: true })), ...nearRows.map((x) => ({ ...x, inList: false }))];
    for (const { p, inList } of all) {
      const four = subjOf(p.matric).every((s) => exp.has(`${p.matric}|${s}`));
      for (const sj of p.subjects) {
        const may = exp.has(`${p.matric}|${sj.subject}`);
        check(`${name} kecemerlangan ${p.matric} ${sj.subject} combo=${combo}`, [!!sj.grade || !!sj.tov || !!sj.lecNames, !!sj.hidden], [may, !may]);
      }
      check(`${name} kecemerlangan ${p.matric} full combination`, !!p.combo, four);
      if (combo && inList) check(`${name} kecemerlangan ${p.matric} named under combo ${combo}`, four, true);
    }
    for (const { miss, p } of nearRows) check(`${name} near miss ${p.matric} subject visible`, exp.has(`${p.matric}|${miss.subject}`), true);
    // Downloads use the same rows
    for (const r of exportRows(rows.map((p) => ({ p })))) {
      for (let j = 1; j <= 4; j++) {
        const k = `${r["No. Matrik"]}|${r[`Subjek ${j}`]}`;
        check(`${name} download ${k}`, r[`Gred ${j}`] === "tidak dipaparkan", !exp.has(k));
      }
    }
  }
  // Ketua Unit still sees everyone who takes a unit subject, with categories
  if (units) check(`${name} kecemerlangan students`, namedList(applyFilter(pupils, parseExcel({}), units).list, parseExcel({}), seen).rows.map((p) => p.matric).sort(),
    STUDENTS.filter((m) => subjOf(m).some((s) => unitOf[s] === u.unit)).sort());
}

// 5. Category definitions (admin, unit KIMIA covers every student via SK, term 2 PSPM; term 1 TOV)
const adm = (f: Record<string, string>, term = 2, unit = "KIMIA") => loadStudents({ session: "2026/2027", term, unit, sis: "", sub: "", jur: "" }, parseStudentFilter(f), U.ADM);
const byM = (rows: { matric: string; gab_pspm: string | null; gab_tov: string | null; combo_pspm: string | null; pngk: string | null }[]) => Object.fromEntries(rows.map((r) => [r.matric, [r.gab_pspm, r.combo_pspm, r.gab_tov]]));
const all2 = await adm({});
check("categories term 2", byM(all2.rows), {
  S1: ["4a", "4A", "4a"], S2: ["3a", "3A 1B+", "3a"], S3: ["lain", "1A 1A- 1B 1C", "lain"],
  S4: ["4a", "4A", "4a"], S5: ["3a", "3A 1A-", "3a"], S6: ["lain", "1A 1B 1C 1D", "lain"],
});
check("filter PSPM 4A", (await adm({ gab: "pspm-4a" })).rows.map((r) => r.matric), ["S1", "S4"]);
check("filter PSPM 3A near miss", (await adm({ gab: "pspm-3a" })).rows.map((r) => r.matric).sort(), ["S2", "S5"]);
check("filter PSPM lain", (await adm({ gab: "pspm-lain" })).rows.map((r) => r.matric).sort(), ["S3", "S6"]);
const t1 = await adm({}, 1);
check("TOV categories term 1 (S6 incomplete TOV)", Object.fromEntries(t1.rows.map((r) => [r.matric, r.gab_tov])),
  { S1: "4a", S2: "3a", S3: "lain", S4: "4a", S5: "3a", S6: null });
check("filter TOV 3A term 1", (await adm({ gab: "tov-3a" }, 1)).rows.map((r) => r.matric).sort(), ["S2", "S5"]);
// PNGK: S1..S6 term 2 values from data.sql (3.4 + 0.1 * row) ; bin 6 = 3.75-3.99, bin 7 = 4.00
const pngk = Object.fromEntries(all2.rows.map((r) => [r.matric, r.pngk]));
check("pngk column present", Object.values(pngk).every((v) => v !== null), true);
const bin6 = (await adm({ pngk: "6" })).rows.map((r) => r.matric).sort();
check("filter PNGK 3.75-3.99", bin6, Object.entries(pngk).filter(([, v]) => Number(v) >= 3.75 && Number(v) < 4).map(([m]) => m).sort());
check("bad filter values ignored", parseStudentFilter({ gab: "x'; drop", pngk: "99" }).gab + parseStudentFilter({ pngk: "99" }).pngk, "");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
