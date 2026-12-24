// Role tests for result visibility. Run with scripts/visibility-test/run.sh (made-up data only).
import { resultScope, studentScope } from "./lib/students.ts";
import { canSijil } from "./lib/committees.ts";
import { loadStudents, parseStudentFilter, comboOptions, gabText } from "./lib/unit.ts";
import { q } from "./lib/db.ts";
import { loadPupils, applyFilter, parseFilter as parseExcel, seenResults, namedList, namedNear, exportRows, nearMiss, shown } from "./lib/excellence.ts";
import type { User, Role } from "./lib/session.ts";
import { execFileSync } from "node:child_process";
import { loadTrend, trendChoices } from "./lib/trend.ts";
import { isDemo, isRealSession, sessionSlug } from "./lib/sessionName.ts";
import { lecturerClassJourneys } from "./lib/journey.ts";
import { clampRange, pngsParam, rangeLabel, inRange, summarise, atLeast, buckets, type PngsRow } from "./lib/pngs.ts";
import { loadPngsTab } from "./lib/pngsTab.ts";
import { statusScope, type StatusKind } from "./lib/statusScope.ts";
import { loadGlam, glamAnalysis, glamNamed, glamExportRows, matrixCells, moveOf } from "./lib/glam.ts";

// run.sh renames the test session to "2026/2027 (demo)" with db/migrations/2026-12-12-demo-session.sql before these tests.
const S = "2026/2027 (demo)";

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
    // Admin, Pengurusan, Ketua Jabatan, Ketua Unit and JK Kecemerlangan: every student, every subject
    if (["admin", "management", "ketua_jabatan", "ketua_unit"].includes(u.role) || u.committees.includes("kecemerlangan")) { out.add(`${m}|${s}`); continue; }
    const ownSubject = teaching.some(([, sub, st]) => sub === s && st === u.id);
    const ownStudent = teaching.some(([c, , st]) => c === classOf[m] && st === u.id);
    if (ownSubject || ownStudent) out.add(`${m}|${s}`);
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
    const scope = { session: S, term: 2, unit, sis: "", sub: "", jur: "" };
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
const pupils = await loadPupils(S, 2);
for (const [name, u] of Object.entries(U)) {
  const opens = ["admin", "management", "ketua_jabatan", "ketua_unit"].includes(u.role) || u.committees.includes("kecemerlangan");
  if (!opens) continue;
  const units = null; // the page's unit scope (boardUnits): every unit for everyone who opens Kecemerlangan, KU and KJ included
  const seen = await seenResults(S, 2, u);
  const exp = expected(u);
  for (const combo of ["", "4A", "3A 1B+"]) for (const basis of ["pspm", "tov", "d1", "d2", "d3"]) {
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
const adm = (f: Record<string, string>, term = 2, unit = "KIMIA") => loadStudents({ session: S, term, unit, sis: "", sub: "", jur: "" }, parseStudentFilter(f), U.ADM);
const byM = (rows: { matric: string; gab_pspm: string | null; gab_tov: string | null; combo_pspm: string | null; pngk: string | null }[]) => Object.fromEntries(rows.map((r) => [r.matric, [r.gab_pspm, r.combo_pspm, r.gab_tov]]));
const all2 = await adm({});
check("categories term 2", byM(all2.rows), {
  S1: ["4a", "4A", "4a"], S2: ["3a", "3A 1B+", "3a"], S3: ["lain", "1A 1A- 1B 1C", "lain"],
  S4: ["4a", "4A", "4a"], S5: ["3a", "3A 1A-", "3a"], S6: ["lain", "1A 1B 1C 1D", "lain"],
});
const ms = async (f: Record<string, string>, term = 2, unit = "KIMIA") => (await adm(f, term, unit)).rows.map((r) => r.matric).sort();
check("filter PSPM 4A", await ms({ gp: "4a" }), ["S1", "S4"]);
check("filter PSPM 3A near miss", await ms({ gp: "3a" }), ["S2", "S5"]);
check("filter PSPM 4A + 3A (multiple)", await ms({ gp: "4a,3a" }), ["S1", "S2", "S4", "S5"]);
check("filter PSPM detailed combination", await ms({ gp: "3A 1B+" }), ["S2"]);
check("filter PSPM two detailed combinations", await ms({ gp: "1A 1A- 1B 1C,1A 1B 1C 1D" }), ["S3", "S6"]);
check("filter PSPM category + combination", await ms({ gp: "4a,1A 1B 1C 1D" }), ["S1", "S4", "S6"]);
check("old link gab=pspm-4a still works", await ms({ gab: "pspm-4a" }), ["S1", "S4"]);
check("TOV and PSPM filters together", await ms({ gt: "3a", gp: "3A 1A-" }), ["S5"]);
// Restricted viewer: lecturer NON (Fizik) teaches SP to class A, so sees SP for everyone but all four subjects only for class A (S1-S3).
// Categories filter everyone they see; a detailed combination only matches students whose four subjects they may all see.
const non = async (f: Record<string, string>) => (await loadStudents({ session: S, term: 2, unit: "FIZIK", sis: "", sub: "", jur: "" }, parseStudentFilter(f), U.NON)).rows.map((r) => r.matric).sort();
check("lecturer category filter covers all students", await non({ gp: "3a" }), ["S2", "S5"]);
check("lecturer detailed combination hidden student not matched", await non({ gp: "3A 1A-" }), []);
check("lecturer detailed combination own student matched", await non({ gp: "3A 1B+" }), ["S2"]);
// Ketua Unit sees every student and every subject now, so the same filter matches the other unit's students too
const kuk = async (f: Record<string, string>) => (await loadStudents({ session: S, term: 2, unit: "KIMIA", sis: "", sub: "", jur: "" }, parseStudentFilter(f), U.KUK)).rows.map((r) => r.matric).sort();
check("KU detailed combination matches any student", await kuk({ gp: "3A 1B+" }), ["S2"]);
check("comboOptions start with 4A and 3A", (await comboOptions(S, 2)).pspm.slice(0, 2).map((o) => o.value), ["4a", "3a"]);
check("comboOptions list each combination", (await comboOptions(S, 2)).pspm.slice(2).map((o) => o.value).sort(), ["1A 1A- 1B 1C", "1A 1B 1C 1D", "3A 1A-", "3A 1B+"]);
// Several programs / subjects / classes at once
const sc = async (sub: string, sis = "") => sorted((await loadStudents({ session: S, term: 2, unit: "MATEMATIK", sis, sub, jur: "" }, parseStudentFilter({}), U.ADM)).rows.map((r) => `${r.matric}|${r.subject}`));
check("scope two subjects", await sc("SM,DM"), sorted(["S1|SM", "S2|SM", "S3|SM", "S4|DM", "S5|DM", "S6|DM"]));
check("scope one subject", await sc("DM"), sorted(["S4|DM", "S5|DM", "S6|DM"]));
check("filter two classes", await ms({ kelas: "A,B" }), ["S1", "S2", "S3", "S4", "S5", "S6"]);
check("filter one class", await ms({ kelas: "B" }), ["S4", "S5", "S6"]);
check("Kecemerlangan two classes", applyFilter(pupils, parseExcel({ cls: "A,B" })).list.length, 6);
check("Kecemerlangan one class", applyFilter(pupils, parseExcel({ cls: "A" })).list.map((p) => p.matric).sort(), ["S1", "S2", "S3"]);
const t1 = await adm({}, 1);
check("TOV categories term 1 (S6 incomplete TOV)", Object.fromEntries(t1.rows.map((r) => [r.matric, r.gab_tov])),
  { S1: "4a", S2: "3a", S3: "lain", S4: "4a", S5: "3a", S6: null });
check("filter TOV 3A term 1", (await adm({ gab: "tov-3a" }, 1)).rows.map((r) => r.matric).sort(), ["S2", "S5"]);
// PNGK: S1..S6 term 2 values from data.sql (3.4 + 0.1 * row) ; bin 6 = 3.75-3.99, bin 7 = 4.00
const pngk = Object.fromEntries(all2.rows.map((r) => [r.matric, r.pngk]));
check("pngk column present", Object.values(pngk).every((v) => v !== null), true);
const bin6 = (await adm({ pngk: "6" })).rows.map((r) => r.matric).sort();
check("filter PNGK 3.75-3.99", bin6, Object.entries(pngk).filter(([, v]) => Number(v) >= 3.75 && Number(v) < 4).map(([m]) => m).sort());
check("bad filter values ignored", parseStudentFilter({ gp: "x'; drop", gt: "4A", pngk: "99" }).gp + parseStudentFilter({ gt: "4A", pngk: "99,x" }).gt + parseStudentFilter({ pngk: "99" }).pngk, "");
check("PNGK several bins", await ms({ pngk: "6,7" }), Object.entries(pngk).filter(([, v]) => Number(v) >= 3.75).map(([m]) => m).sort());

// Cells show the combination itself, never a "Lain-lain" label
check("gabText other combination", [gabText("lain", "2A 2A-"), gabText("lain", null), gabText("3a", "3A 1B+"), gabText("4a", "4A"), gabText(null, null)], ["2A 2A-", "", "3A (near miss)", "4A", ""]);
const kukSeen = await seenResults(S, 2, U.KUK);
check("Kecemerlangan export never says Lain-lain", exportRows(namedList(pupils, parseExcel({}), kukSeen).rows.map((p) => ({ p }))).some((r) => JSON.stringify(r).includes("Lain")), false);

// Sijil and senarai penerima: Admin, Pengurusan and JK Sijil only; JK XPRO, Ketua XPRO, KU and KJ no longer
const JKS = { ...mk(11, "JKS", "lecturer", "MATEMATIK", "MATEMATIK"), committees: ["sijil"] };
const XP = { ...mk(12, "XP", "lecturer", "MATEMATIK", "MATEMATIK"), committees: ["xpro", "xpro_ketua"] };
check("sijil access", [U.ADM, U.MGT, JKS, XP, U.KUM, U.KJM, U.SMA, U.JKX].map((u) => canSijil(u)), [true, true, true, false, false, false, false, false]);

// Trend filters: every chart follows sistem, jurusan, unit and subjek (college-wide figures, the same for every role)
{
  const none = { sis: "", jur: "", u: "", sub: "" };
  const T = (f: Partial<typeof none>) => loadTrend(S, [S], { ...none, ...f });
  const all = await T({});
  check("trend: no filter, 6 students each semester", all.series.map((r) => `${r.term}:${r.n}`), ["1:6", "2:6"]);
  check("trend: no filter, every subject listed", all.subj.map((r) => r.subject).sort(), ["DM", "SB", "SK", "SM", "SP"]);
  const sm = await T({ sub: "SM" });
  check("trend: subjek SM keeps only SM students for PNGS", sm.series.map((r) => r.n), [3, 3]);
  check("trend: subjek SM min NG is SM only (A, A, B)", Number(sm.series[0].ng).toFixed(2), "3.67");
  check("trend: subjek SM table has only SM", sm.subj.map((r) => r.subject), ["SM"]);
  check("trend: subjek SM movement counts 3 students", sm.move.reduce((a, m) => a + m.n, 0), 3);
  check("trend: subjek SM diagnostik has only the SM mark", sm.journey.filter((j) => j.step === "D1" && j.label === null).length, 1);
  check("trend: subjek SP has no diagnostik", (await T({ sub: "SP" })).journey.filter((j) => j.step !== "P").length, 0);
  const mat = await T({ u: "MATEMATIK" });
  check("trend: unit Matematik keeps SM and DM", mat.subj.map((r) => r.subject).sort(), ["DM", "SM"]);
  check("trend: unit Matematik keeps all 6 students for PNGS", mat.series.map((r) => r.n), [6, 6]);
  check("trend: several subjects at once", (await T({ sub: "SM,DM" })).subj.map((r) => r.subject).sort(), ["DM", "SM"]);
  check("trend: unit and subjek together", (await T({ u: "MATEMATIK", sub: "SK" })).subj.length, 0);
  check("trend: matching sistem keeps everyone", (await T({ sis: "SDS-1|2" })).series.map((r) => r.n), [6, 6]);
  const ses = await T({ sis: "SES-3|4" });
  check("trend: other sistem shows nothing", [ses.series.length, ses.subj.length, ses.move.length, ses.journey.length, ses.byProg.length], [0, 0, 0, 0, 0]);
  check("trend: matching jurusan keeps everyone", (await T({ jur: "SAINS FIZIKAL" })).series.map((r) => r.n), [6, 6]);
  check("trend: other jurusan shows nothing", (await T({ jur: "SAINS HAYAT,PERAKAUNAN" })).series.length, 0);
  check("trend: across sessions follows subjek", [...new Set((await T({ sub: "SK" })).across.map((r) => r.subject))], ["SK"]);
  check("trend: unit and subjek choices from the session", (await trendChoices(S)).map((c) => c.subject), ["DM", "SB", "SK", "SM", "SP"]);
  check("trend: a session with no data gives no choices", (await trendChoices("2025/2026")).length, 0);
}

// Perjalanan gred per kelas (lecturer profile): class mean NG per step, both semesters, within the viewer's resultScope
{
  const j = await lecturerClassJourneys(U.ADM, S, 4);   // SKA teaches SK in class A and class B, both semesters
  const key = (r: (typeof j)[number]) => `${r.term}|${r.class}|${r.subject}`;
  check("journey: SKA has SK A and B in both semesters", j.map(key), ["1|A|SK", "1|B|SK", "2|A|SK", "2|B|SK"]);
  const a1 = j.find((r) => key(r) === "1|A|SK")!, b1 = j.find((r) => key(r) === "1|B|SK")!, b2 = j.find((r) => key(r) === "2|B|SK")!;
  check("journey: class A PSPM I mean of A, A, A", [a1.pspm.ng?.toFixed(2), a1.pspm.n, a1.n], ["4.00", 3, 3]);
  check("journey: class B D1 counts the one mark only", [b1.d1.n, b1.d2.n, b1.d2.ng], [1, 0, null]);
  check("journey: class B Sem II TOV is the PSPM I mean", b2.tov.ng?.toFixed(2), b1.pspm.ng?.toFixed(2));
  check("journey: sasaran only from students with a TOV", b1.etr === null || b1.tov.n > 0, true);
  // Follows resultScope; today every signed-in user sees every result (lib/students.ts), so another lecturer's view is the same
  check("journey: follows resultScope (all results open today)", (await lecturerClassJourneys(U.SMA, S, 4)).map(key), j.map(key));
  check("journey: a lecturer with no classes has none", (await lecturerClassJourneys(U.ADM, S, 1)).length, 0);
}

// Analisis PNGS (PSPM page): range helpers, and counts that match SQL on the same students
{
  check("pngs: range clamps to 0.00-4.00 and puts the low end first", [clampRange(4.2, -1), clampRange(3.7, 3.5), clampRange(3.456, 4)], [[0, 4], [3.5, 3.7], [3.46, 4]]);
  check("pngs: URL values", [pngsParam("3.5"), pngsParam("4.00"), pngsParam("0"), pngsParam("abc"), pngsParam("5"), pngsParam("-1"), pngsParam(""), pngsParam(undefined)],
    [3.5, 4, 0, null, null, null, null, null]);
  check("pngs: labels", [rangeLabel(4, 4), rangeLabel(3.5, 4), rangeLabel(3.5, null), rangeLabel(4, null), rangeLabel(null, 2.99), rangeLabel(null, null)],
    ["4.00", "3.50–4.00", "≥ 3.50", "4.00", "≤ 2.99", ""]);
  check("pngs: both ends included", [inRange(3.5, 3.5, 4), inRange(4, 3.5, 4), inRange(3.49, 3.5, 4), inRange(4, 4, 4), inRange(3.99, 4, 4), inRange(3.8, 3.5, 3.79)], [true, true, false, true, false, false]);
  const mkRow = (pngs: number, aliran: string, n = 1): PngsRow => ({ pngs, aliran, jurusan: "J", sistem: "S", jurName: "J", n });
  const toy = [mkRow(4, "M002", 3), mkRow(3.5, "M001", 2), mkRow(3.49, "M001"), mkRow(2.1, "M002", 4)];
  const t1 = summarise(toy, 3.5, 4);
  check("pngs: toy range 3.50-4.00", [t1.total, t1.n, t1.mean?.toFixed(2), t1.groups.map((g) => `${g.aliran}:${g.n}/${g.total}`)], [10, 5, "3.80", ["M001:2/3", "M002:3/7"]]);
  check("pngs: toy cards", [atLeast(toy, 4).n, atLeast(toy, 3.5).n, atLeast(toy, 3.5).pct], [3, 5, 50]);
  const bk = buckets(toy, 3.5, 4);
  check("pngs: buckets (81, 4.00 last, 3.49 in 3.45-3.49)", [bk.length, bk[80].inside, bk[69].outside, bk[70].inside, bk[42].outside], [81, 3, 1, 2, 4]);
  check("pngs: empty", [summarise([], 0, 4).pct, summarise([], 0, 4).mean], [null, null]);

  const FROM = `from student_term st join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric join aliran a on a.code = e.aliran
    where st.session = $1 and st.term = 1 and st.pngs is not null`;
  const raw = await q<{ pngs: string; aliran: string; label: string; jurusan: string; n: number }>(
    `select st.pngs, e.aliran, a.label, a.jurusan, count(*)::int n ${FROM} group by 1, 2, 3, 4`, [S]);
  const rows: PngsRow[] = raw.map((r) => ({ pngs: Number(r.pngs), aliran: r.aliran, jurusan: r.jurusan, sistem: r.label, jurName: r.jurusan, n: r.n }));
  const [d] = await q<{ total: number; a4: number; a35: number; mid: number; one: number; mean: string }>(
    `select count(*)::int total, (count(*) filter (where st.pngs >= 4))::int a4, (count(*) filter (where st.pngs >= 3.5))::int a35,
            (count(*) filter (where st.pngs between 3.6 and 3.8))::int mid, (count(*) filter (where st.pngs = 3.7))::int one,
            avg(st.pngs) filter (where st.pngs between 3.6 and 3.8) mean ${FROM}`, [S]);
  const mid = summarise(rows, 3.6, 3.8);
  check("pngs: matches SQL on test data", [atLeast(rows, 0).total, atLeast(rows, 4).n, atLeast(rows, 3.5).n, mid.n, summarise(rows, 3.7, 3.7).n, mid.mean === null ? null : mid.mean.toFixed(4)],
    [d.total, d.a4, d.a35, d.mid, d.one, d.mean === null ? null : Number(d.mean).toFixed(4)]);
  check("pngs: test data has students in range", d.total > 0 && d.mid > 0, true);

  // PNGS tab (PSPM and Kecemerlangan pages share lib/pngsTab.ts): PSPM's filter, and Kecemerlangan's student list
  const ws = (t: string) => `st.session = $1 and $2::int > 0 and ${t} and ('' = '' or true)`;
  const all = await loadPngsTab(ws, [S, 1], 1);
  check("pngsTab: PSPM rows match the Analisis PNGS query", atLeast(all.rows, 0).total, d.total);
  check("pngsTab: Taburan PNGS counts every student with PNGS", all.binTotal, d.total);
  check("pngsTab: aliran table counts every student", all.byAliran.reduce((a, r) => a + r.n, 0), d.total);
  const kp = applyFilter(await loadPupils(S, 1), parseExcel({}), null).base;
  const sub = kp.slice(0, Math.max(1, kp.length - 1));
  const kt = await loadPngsTab((t) => `st.session = $1 and ${t} and st.matric = any($2::text[])`, [S, sub.map((p) => p.matric)], 1);
  check("pngsTab: Kecemerlangan counts only its own students", [atLeast(kt.rows, 0).total, atLeast(kt.rows, 4).n],
    [sub.filter((p) => p.pngs !== null).length, sub.filter((p) => p.pngs !== null && Number(p.pngs) >= 4).length]);
  check("pngsTab: Kecemerlangan aliran table and bins agree", [kt.binTotal, kt.byAliran.reduce((a, r) => a + r.n, 0)], [atLeast(kt.rows, 0).total, sub.length]);
}

// Status views (components/GradeStatus.tsx, scope from lib/statusScope.ts): which class × subject rows each user sees.
// JK Kecemerlangan checks diagnostic upload progress for the whole college, so on the Diagnostik status they see every
// class and subject whatever their role; on the TOV and PSPM status they keep their own role's scope.
{
  const JKK = { ...U.KUK, code: "JKK", committees: ["kecemerlangan"] };   // a Ketua Unit who also sits on JK Kecemerlangan
  const all = teaching.map(([c, sub]) => `${c}|${sub}`).sort();
  const ownRole = (u: User) => sorted(teaching.filter(([c, sub, st]) =>
    ["admin", "management"].includes(u.role) || (u.role === "ketua_unit" && unitOf[sub] === u.unit)
    || (u.role === "ketua_jabatan" && (u.jabatan === "MATEMATIK" ? ["MATEMATIK"] : ["KIMIA", "FIZIK", "BIOLOGI"]).includes(unitOf[sub]))
    || (u.role === "lecturer" && st === u.id)).map(([c, sub]) => `${c}|${sub}`));
  const seen = async (u: User, kind: StatusKind) => {
    const sc = statusScope(u, kind, "$2");
    return (await q<{ k: string }>(`select distinct tc.class || '|' || tc.subject k
      from (select distinct session, term, class, subject from teaching where session = $1 and term = 1) tc
      join subject sub on sub.code = tc.subject where ${sc.sql}`, [S, ...sc.params])).map((r) => r.k).sort();
  };
  for (const [name, u] of [...Object.entries(U), ["KUM as lecturer", KUM_AS_LECT] as const, ["JKK", JKK] as const]) {
    const jk = u.committees.includes("kecemerlangan");
    check(`status diag: ${name}`, await seen(u, "diag"), jk ? all : ownRole(u));
    for (const kind of ["tov", "pspm"] as const) check(`status ${kind}: ${name}`, await seen(u, kind), ownRole(u));
  }
  check("status diag: JK Kecemerlangan lecturer who teaches nothing sees every class", (await seen(U.JKX, "diag")).length, all.length);
  check("status tov: JK Kecemerlangan lecturer who teaches nothing sees none", (await seen(U.JKX, "tov")).length, 0);
}

// Near miss on Diagnostik 1, 2 or 3 (Kecemerlangan Asas): grade from the mark, all four subjects need that test
{
  check("near miss basis param", ["tov", "d1", "d2", "d3", "pspm", "x", ""].map((b) => parseExcel({ basis: b }).basis), ["tov", "d1", "d2", "d3", "pspm", "tov", "tov"]);
  const ins = (rows: [string, string, number][]) => rows.map(([m, sub, mark]) => `('${S}',2,2,'${m}','${sub}',${mark})`).join(",");
  // S1: three A and SP below A; S4: SB missing (three subjects only); S5: four A
  execFileSync("psql", ["-qc", `insert into diagnostic (session, term, test, matric, subject, mark) values ${ins([
    ["S1", "SM", 90], ["S1", "SK", 85], ["S1", "SP", 55], ["S1", "SB", 95], ["S4", "DM", 90], ["S4", "SK", 90], ["S4", "SP", 60],
    ["S5", "DM", 90], ["S5", "SK", 90], ["S5", "SP", 90], ["S5", "SB", 90]])}; refresh materialized view v_diag`]);
  const pp = await loadPupils(S, 2);
  const nm = (b: string) => applyFilter(pp, parseExcel({ basis: b }), null).near.map(({ p, miss }) => `${p.matric}|${miss.subject}`).sort();
  check("near miss D2", nm("d2"), ["S1|SP"]);
  check("near miss D1 (no term-2 D1 marks)", nm("d1"), []);
  check("near miss D3 (no term-2 D3 marks)", nm("d3"), []);
  check("near miss PSPM unchanged", nm("pspm"), ["S2|SP", "S5|DM"]);
  const s1 = pp.find((p) => p.matric === "S1")!;
  check("near miss D2 grade below A", nearMiss(s1, "d2")?.d2 !== "A" && !!nearMiss(s1, "d2")?.d2, true);
  const [row] = exportRows(namedNear(applyFilter(pp, parseExcel({ basis: "d2" }), null).near, null), "d2");
  check("near miss D2 download columns", Object.keys(row).filter((k) => k.includes("subjek itu")), ["D2 subjek itu", "TOV subjek itu", "Gred PSPM subjek itu", "Markah D2 subjek itu", "Pensyarah subjek itu"]);
  const [rowT] = exportRows(namedNear(applyFilter(pp, parseExcel({ basis: "tov" }), null).near, null), "tov");
  if (rowT) check("near miss TOV download columns unchanged", Object.keys(rowT).filter((k) => k.includes("subjek itu")), ["TOV subjek itu", "Gred PSPM subjek itu", "Pensyarah subjek itu"]);
  // A subject the viewer may not see loses its diagnostik grade too, and is never named as the near-miss subject
  const masked = shown(s1, new Set(["S1|SM", "S1|SK", "S1|SB"]));
  check("D2 masked on hidden subject", masked.subjects.find((x) => x.subject === "SP")!.d2, null);
  check("D2 near miss hidden when its subject is hidden", namedNear([{ p: s1, miss: nearMiss(s1, "d2")! }], new Set(["S1|SM", "S1|SK", "S1|SB"])).length, 0);
  execFileSync("psql", ["-qc", `delete from diagnostic where session = '${S}' and term = 2 and test = 2; refresh materialized view v_diag`]);
}

// GLAM tab (Kecemerlangan): participants per student × subject from glam_participant; GLAM vs the other students of the same subjects
{
  execFileSync("psql", ["-qc", `insert into glam_participant values ('${S}',1,'SP','S2'),('${S}',1,'SP','S3'),('${S}',1,'DM','S6')`]);
  // one student in two subjects: 4 entries, 3 students
  execFileSync("psql", ["-qc", `insert into glam_participant values ('${S}',1,'SK','S2')`]);
  check("glam: entries vs students", [(await loadGlam(S, 1)).listed, (await loadGlam(S, 1)).listedStudents], [4, 3]);
  execFileSync("psql", ["-qc", `delete from glam_participant where subject = 'SK'`]);
  const pp = await loadPupils(S, 1);
  const base = applyFilter(pp, parseExcel({}), null).base;
  const gl = await loadGlam(S, 1);
  check("glam: list loaded", [gl.listed, gl.listedStudents, [...gl.keys].sort()], [3, 3, ["S2|SP", "S3|SP", "S6|DM"]]);
  check("glam: no list for semester 2", (await loadGlam(S, 2)).listed, 0);
  const a = glamAnalysis(base, gl, null);
  const k = (es: { p: { matric: string }; s: { subject: string } }[]) => es.map((e) => `${e.p.matric}|${e.s.subject}`).sort();
  check("glam: subjects with participants", a.subjects, ["DM", "SP"]);
  check("glam: participants", k(a.glam), ["S2|SP", "S3|SP", "S6|DM"]);
  check("glam: comparison = other students of the same subjects", k(a.non), ["S1|SP", "S4|DM", "S4|SP", "S5|DM", "S5|SP", "S6|SP"]);
  check("glam: naik + sama + turun = with TOV", [a.all.glam.naik + a.all.glam.sama + a.all.glam.turun, a.all.non.naik + a.all.non.sama + a.all.non.turun],
    [a.all.glam.withTov, a.all.non.withTov]);
  check("glam: students and PNGS", [a.students.glam, a.students.glam + a.students.other], [3, base.length]);
  check("glam: bukan GLAM students = distinct students of the comparison entries", a.students.nonGlam, 4);
  check("glam: by subject adds up", a.bySubject.map((r) => r.glam.n + r.non.n), [3, 6]);
  check("glam: by TOV adds up", [a.byTov.reduce((x, r) => x + r.glam.n, 0) + a.glam.filter((e) => !e.s.tov).length, a.byTov.reduce((x, r) => x + r.non.n, 0) + a.non.filter((e) => !e.s.tov).length], [3, 6]);
  check("glam: matrix counts every entry with PSPM", matrixCells(a.glam).reduce((x, c) => x + c.n, 0), 3);
  const one = glamAnalysis(base, gl, null, "SP");
  check("glam: one subject", [k(one.glam), one.non.length, one.bySubject.map((r) => r.subject)], [["S2|SP", "S3|SP"], 4, ["SP"]]);
  check("glam: unit scope (Matematik) keeps only its subjects", k(glamAnalysis(base, gl, ["MATEMATIK"]).glam), ["S6|DM"]);
  check("glam: unit scope with no GLAM subject", glamAnalysis(base, gl, ["KIMIA"]).subjects, []);
  // Named list: only results the viewer may see (lib/students.ts unrestricted: currently every role sees every result)
  const named = async (u: User) => k(glamNamed(a.glam, await seenResults(S, 1, u)));
  for (const [name, u] of Object.entries(U)) check(`glam named: ${name}`, await named(u), ["S2|SP", "S3|SP", "S6|DM"]);
  check("glam named: a restricted viewer sees only their own results", k(glamNamed(a.glam, new Set(["S2|SP", "S6|DM", "S1|SM"]))), ["S2|SP", "S6|DM"]);
  for (const m of ["naik", "sama", "turun"]) check(`glam move filter ${m}`, glamNamed(a.glam, null, m).every((e) => moveOf(e.s) === m), true);
  check("glam move filters cover every entry with TOV", ["naik", "sama", "turun"].reduce((x, m) => x + glamNamed(a.glam, null, m).length, 0), a.all.glam.withTov);
  const rows = glamExportRows(glamNamed(a.glam, null));
  check("glam download", [rows.length, Object.keys(rows[0]).slice(0, 7)], [3, ["Bil", "No. Matrik", "Nama", "Kelas", "Sistem", "Jurusan", "Subjek"]]);
  // Beza lonjakan (TOV setara) only uses subject × TOV grades that both groups have
  const both = a.glam.filter((g) => g.s.tov && a.non.some((n) => n.s.subject === g.s.subject && n.s.tov === g.s.tov)).length;
  check("glam matched covers TOV grades in both groups", a.matched.covered, both);
  execFileSync("psql", ["-qc", `delete from glam_participant where session = '${S}'`]);
  check("glam: empty list", glamAnalysis(base, await loadGlam(S, 1), null).subjects, []);
}

// Demo session: the rename keeps every row, and a real session of the same years is separate and starts empty
const sess = await q<{ code: string; is_current: boolean }>(`select code, is_current from academic_session order by code`);
check("demo rename: only the demo session, still current", sess.map((r) => `${r.code}|${r.is_current}`), ["2026/2027 (demo)|true"]);
execFileSync("psql", ["-qc", "insert into academic_session(code) values ('2026/2027')"]);
check("real 2026/2027 is a separate, empty session", (await loadPupils("2026/2027", 2)).length, 0);
check("demo session data unchanged after adding the real one", (await loadPupils(S, 2)).length, pupils.length);
check("session names", [isDemo(S), isDemo("2026/2027"), isRealSession("2026/2027"), isRealSession(S), sessionSlug(S), sessionSlug("2026/2027")],
  [true, false, true, false, "2026-2027-demo", "2026-2027"]);

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
