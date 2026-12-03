import "server-only";
import { q } from "./db";
import { PNGS_BINS } from "./students";
import type { User } from "./session";

/**
 * Unit page: analysis of one unit's subjects (e.g. Matematik = AM, DM, SM) by subject, sistem, jurusan, class and student.
 * Never shows lecturer names. Every unit member may open their own unit's page.
 */

/** Units this user may open. Admin and management: every unit with subjects. Ketua Jabatan: units in their jabatan. Others: their own unit. */
export async function unitChoices(u: User): Promise<string[]> {
  if (u.role === "admin" || u.role === "management")
    return (await q<{ code: string }>(`select distinct unit code from subject where counted and unit is not null order by 1`)).map((r) => r.code);
  if (u.role === "ketua_jabatan")
    return (await q<{ code: string }>(`select distinct s.unit code from subject s join unit u on u.code = s.unit where s.counted and u.jabatan = $1 order by 1`, [u.jabatan])).map((r) => r.code);
  return u.unit ? [u.unit] : [];
}

export async function unitSubjects(unit: string) {
  return (await q<{ code: string }>(`select code from subject where unit = $1 and counted order by code`, [unit])).map((r) => r.code);
}

export type Exam = "pspm" | "d1" | "d2";
export const EXAM_LABEL: Record<Exam, string> = { pspm: "PSPM", d1: "Diagnostik 1", d2: "Diagnostik 2" };

/** One row per student × subject for the chosen exam, with the same columns whatever the exam. */
export function source(exam: Exam) {
  if (exam === "pspm")
    return `(select session, term, matric, student_name, class, aliran_label, jurusan, subject, unit, grade, ng,
                    tov_grade, tov_ng, etr_grade, etr_ng, score, band from v_result)`;
  return `(select d.session, d.term, d.matric, d.student_name, d.class, d.aliran_label, a.jurusan, d.subject, d.unit, d.grade, d.ng,
                  d.tov_grade, d.tov_ng, d.etr_grade, d.etr_ng, d.ng - d.tov_ng as score, b.code as band
           from v_diag d join aliran a on a.code = d.aliran
           left join (select code, min_score lo, lead(min_score) over (order by min_score) hi from achievement_band) b
             on d.ng - d.tov_ng >= b.lo and (b.hi is null or d.ng - d.tov_ng < b.hi)
           where d.test = ${exam === "d1" ? 1 : 2})`;
}

/** Page-wide filters. $1 session · $2 term · $3 unit · $4 sistem · $5 subject · $6 jurusan */
export type Scope = { session: string; term: number; unit: string; sis: string; sub: string; jur: string };
const WHERE = `v.session = $1 and v.term = $2 and v.unit = $3 and ($4 = '' or v.aliran_label = $4) and ($5 = '' or v.subject = $5) and ($6 = '' or v.jurusan = $6)`;
const args = (s: Scope) => [s.session, s.term, s.unit, s.sis, s.sub, s.jur];
const BM = `left join benchmark bm on bm.session = v.session and bm.term = v.term and bm.aliran_label = v.aliran_label and bm.subject = v.subject`;
const MEASURES = `count(*)::int n, count(distinct v.matric)::int students, avg(v.ng) ng, avg(bm.ng_bmkpm) bmkpm,
  100.0 * avg((v.ng >= 3.67)::int) pct_am, 100.0 * avg((v.ng < 2)::int) pct_fail,
  100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
  avg(v.score) score, count(*) filter (where v.tov_ng is null)::int no_tov`;

export type Measures = {
  n: number; students: number; ng: string | null; bmkpm: string | null; pct_am: string | null; pct_fail: string | null;
  pct_etr: string | null; score: string | null; no_tov: number;
};
export type Group = Measures & { subject: string; aliran_label: string; jurusan: string; grades: Record<string, number> | null };
export type ClassRow = Measures & { subject: string; aliran_label: string; jurusan: string; class: string; mean: string | null };
export type TrendRow = { subject: string; aliran_label: string; stage: Exam; ng: string | null; pct_etr: string | null; n: number };

export async function loadUnit(exam: Exam, s: Scope) {
  const src = source(exam);
  const [[kpi], [kmk], groups, classes, trend, subjects] = await Promise.all([
    q<Measures>(`select ${MEASURES} from ${src} v ${BM} where ${WHERE}`, args(s)),
    // KMK reference: every unit, same exam and semester
    q<{ score: string | null; pct_etr: string | null }>(
      `select avg(v.score) score, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr
       from ${src} v where v.session = $1 and v.term = $2`, [s.session, s.term]),
    q<Group>(
      `with g as (select v.subject, v.aliran_label, v.jurusan, ${MEASURES}
                  from ${src} v ${BM} where ${WHERE} group by v.subject, v.aliran_label, v.jurusan),
            c as (select subject, aliran_label, jurusan, jsonb_object_agg(grade, n) grades
                  from (select v.subject, v.aliran_label, v.jurusan, v.grade, count(*) n from ${src} v where ${WHERE} group by 1, 2, 3, 4) x
                  group by 1, 2, 3)
       select g.*, c.grades from g left join c using (subject, aliran_label, jurusan) order by subject, aliran_label, jurusan`, args(s)),
    // Classes: lonjakan compared with the mean of the same subject and sistem across KMK
    q<ClassRow>(
      `select v.subject, v.aliran_label, min(v.jurusan) jurusan, v.class, ${MEASURES}, max(m.mean) mean
       from ${src} v ${BM}
       join (select session, term, subject, aliran_label, avg(score) mean from ${src} x where x.session = $1 and x.term = $2 group by 1, 2, 3, 4) m
         on m.session = v.session and m.term = v.term and m.subject = v.subject and m.aliran_label = v.aliran_label
       where ${WHERE}
       group by v.subject, v.aliran_label, v.class order by v.subject, v.aliran_label, avg(v.score) desc nulls last`, args(s)),
    q<TrendRow>(
      `select v.subject, v.aliran_label, v.stage, avg(v.ng) ng, count(*)::int n,
              100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr
       from (select *, 'pspm' stage from ${source("pspm")} p union all select *, 'd1' from ${source("d1")} a
             union all select *, 'd2' from ${source("d2")} b) v
       where ${WHERE} group by 1, 2, 3`, args(s)),
    q<{ code: string }>(`select code from subject where unit = $1 and counted order by code`, [s.unit]),
  ]);
  return { kpi, kmk, groups, classes, trend, subjects: subjects.map((r) => r.code) };
}

/* ───────── Strengths and problems ───────── */

export type Finding = {
  kind: "pos" | "neg";
  /** What it is about, e.g. "SM · SDS · Hayat" or "Kelas M1K2 · SM" */
  title: string;
  /** Plain-language finding */
  text: string;
  /** The figure that triggered it, e.g. "+0.21" */
  value: string;
  /** How far past its threshold (for ordering) */
  weight: number;
  /** Student-list filter that shows the students behind it */
  list: Partial<StudentFilter> & { sub: string; sis: string; jur?: string };
};

const MIN_N = 10;
const sign = (v: number) => { const r = Math.round(v * 100) / 100; return r === 0 ? "±0.00" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(2)}`; };

/** Rules, shown to users on the page. Kept here so the page and the logic agree. */
export const RULES = {
  bmkpm: 0.1, lonjakanHigh: 0.33, etrHigh: 70, etrLow: 40, fail: 10, classGap: 0.3, trend: 0.15,
};

export function findings(
  exam: Exam, groups: Group[], classes: ClassRow[], trend: TrendRow[],
  label: (subject: string, sis: string, jur?: string) => string,
): Finding[] {
  const out: Finding[] = [];
  for (const g of groups) {
    if (g.n < MIN_N) continue;
    const title = label(g.subject, g.aliran_label, g.jurusan);
    const list = { sub: g.subject, sis: g.aliran_label, jur: g.jurusan };
    const ng = Number(g.ng);
    if (exam === "pspm" && g.bmkpm !== null) {
      const d = ng - Number(g.bmkpm);
      if (d >= RULES.bmkpm) out.push({ kind: "pos", title, text: `Min NG ${ng.toFixed(2)}, atas min BMKPM ${Number(g.bmkpm).toFixed(2)}`, value: sign(d), weight: d / RULES.bmkpm, list });
      if (d <= -RULES.bmkpm) out.push({ kind: "neg", title, text: `Min NG ${ng.toFixed(2)}, bawah min BMKPM ${Number(g.bmkpm).toFixed(2)}`, value: sign(d), weight: -d / RULES.bmkpm, list: { ...list, st: "belum" } });
    }
    if (g.score !== null) {
      const sc = Number(g.score);
      if (sc >= RULES.lonjakanHigh) out.push({ kind: "pos", title, text: "Lonjakan min tahap Cemerlang (band A atau A*)", value: sign(sc), weight: sc / RULES.lonjakanHigh, list });
      if (sc < 0) out.push({ kind: "neg", title, text: "Lonjakan min negatif: purata pelajar di bawah TOV", value: sign(sc), weight: 1 + -sc / 0.33, list: { ...list, st: "belum" } });
    }
    if (g.pct_etr !== null) {
      const p = Number(g.pct_etr);
      if (p >= RULES.etrHigh) out.push({ kind: "pos", title, text: `${Math.round(p)}% pelajar capai sasaran`, value: `${Math.round(p)}%`, weight: p / RULES.etrHigh, list: { ...list, st: "capai" } });
      if (p < RULES.etrLow) out.push({ kind: "neg", title, text: `Hanya ${Math.round(p)}% pelajar capai sasaran`, value: `${Math.round(p)}%`, weight: RULES.etrLow / Math.max(p, 5), list: { ...list, st: "belum" } });
    }
    const f = Number(g.pct_fail ?? 0);
    if (f >= RULES.fail) out.push({ kind: "neg", title, text: `${Math.round(f)}% pelajar gred C- ke bawah`, value: `${Math.round(f)}%`, weight: f / RULES.fail, list: { ...list, gred: "gagal" } });
  }
  for (const c of classes) {
    if (c.n < MIN_N || c.score === null || c.mean === null) continue;
    const d = Number(c.score) - Number(c.mean);
    const title = `Kelas ${c.class} · ${c.subject}`;
    const list = { sub: c.subject, sis: c.aliran_label, kelas: c.class };
    if (d >= RULES.classGap) out.push({ kind: "pos", title, text: `Lonjakan ${sign(Number(c.score))}, jauh atas min KMK subjek ini`, value: sign(d), weight: d / RULES.classGap, list });
    if (d <= -RULES.classGap) out.push({ kind: "neg", title, text: `Lonjakan ${sign(Number(c.score))}, jauh bawah min KMK subjek ini`, value: sign(d), weight: -d / RULES.classGap, list: { ...list, st: "belum" } });
  }
  // Change from the previous test of the semester: D1 → D2, D2 → PSPM
  const prev: Partial<Record<Exam, Exam>> = { d2: "d1", pspm: "d2" };
  const before = prev[exam];
  if (before) {
    const key = (t: TrendRow) => `${t.subject}|${t.aliran_label}`;
    const old = new Map(trend.filter((t) => t.stage === before).map((t) => [key(t), t]));
    for (const t of trend.filter((x) => x.stage === exam && x.n >= MIN_N)) {
      const o = old.get(key(t));
      if (!o || o.ng === null || t.ng === null) continue;
      const d = Number(t.ng) - Number(o.ng);
      const title = label(t.subject, t.aliran_label);
      const from = EXAM_LABEL[before];
      if (d >= RULES.trend) out.push({ kind: "pos", title, text: `Min NG naik dari ${from} (${Number(o.ng).toFixed(2)} → ${Number(t.ng).toFixed(2)})`, value: sign(d), weight: d / RULES.trend, list: { sub: t.subject, sis: t.aliran_label } });
      if (d <= -RULES.trend) out.push({ kind: "neg", title, text: `Min NG turun dari ${from} (${Number(o.ng).toFixed(2)} → ${Number(t.ng).toFixed(2)})`, value: sign(d), weight: -d / RULES.trend, list: { sub: t.subject, sis: t.aliran_label, st: "belum" } });
    }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/* ───────── Student list ───────── */

export type StudentFilter = { kelas: string; gred: string; st: "" | "capai" | "belum" | "tiada"; band: string; pngs: string };
export const GRADE_GROUPS: Record<string, { label: string; sql: string }> = {
  am: { label: "A dan A-", sql: "v.ng >= 3.67" },
  bplus: { label: "B+ ke bawah", sql: "v.ng <= 3.33" },
  gagal: { label: "C- ke bawah (gagal)", sql: "v.ng < 2" },
};

export function parseStudentFilter(sp: Record<string, string | undefined>): StudentFilter {
  const st = ["capai", "belum", "tiada"].includes(sp.st ?? "") ? (sp.st as StudentFilter["st"]) : "";
  return { kelas: sp.kelas ?? "", gred: sp.gred ?? "", st, band: sp.band ?? "", pngs: sp.pngs ?? "" };
}

export type StudentRow = {
  matric: string; student_name: string; class: string; aliran_label: string; jurusan: string; subject: string;
  tov_grade: string | null; etr_grade: string | null; grade: string; ng: string; score: string | null; band: string | null;
  d1: string | null; d2: string | null; pspm: string | null; pngs: string | null;
};

/** Students of the unit matching the page filters and the student filters, one row per student × subject. */
export async function loadStudents(exam: Exam, s: Scope, f: StudentFilter, limit?: number) {
  const cond: string[] = [];
  const params: unknown[] = args(s);
  const add = (sql: string, v: unknown) => { params.push(v); cond.push(sql.replace("?", `$${params.length}`)); };
  if (f.kelas) add("v.class = ?", f.kelas);
  if (GRADE_GROUPS[f.gred]) cond.push(GRADE_GROUPS[f.gred].sql);
  else if (f.gred) add("v.grade = ?", f.gred);
  if (f.st === "capai") cond.push("v.ng >= v.etr_ng");
  if (f.st === "belum") cond.push("v.ng < v.etr_ng");
  if (f.st === "tiada") cond.push("v.tov_ng is null");
  if (f.band) add("v.band = ?", f.band);
  const bin = PNGS_BINS[Number(f.pngs)];
  if (f.pngs !== "" && bin) { add("st.pngs >= ?", bin.lo); add("st.pngs < ?", bin.hi); }
  const where = [WHERE, ...cond].join(" and ");
  const from = `from ${source(exam)} v
    left join v_diag d1 on d1.session = v.session and d1.term = v.term and d1.test = 1 and d1.matric = v.matric and d1.subject = v.subject
    left join v_diag d2 on d2.session = v.session and d2.term = v.term and d2.test = 2 and d2.matric = v.matric and d2.subject = v.subject
    left join v_result p on p.session = v.session and p.term = v.term and p.matric = v.matric and p.subject = v.subject
    left join student_term st on st.session = v.session and st.term = v.term and st.matric = v.matric
    where ${where}`;
  const [rows, [{ n }]] = await Promise.all([
    q<StudentRow>(
      `select v.matric, v.student_name, v.class, v.aliran_label, v.jurusan, v.subject, v.tov_grade, v.etr_grade, v.grade, v.ng, v.score, v.band,
              d1.grade d1, d2.grade d2, p.grade pspm, st.pngs
       ${from} order by v.subject, v.class, v.student_name ${limit ? `limit ${Number(limit)}` : ""}`, params),
    q<{ n: number }>(`select count(*)::int n ${from}`, params),
  ]);
  return { rows, total: n };
}
