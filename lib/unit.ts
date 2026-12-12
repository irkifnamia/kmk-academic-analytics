import "server-only";
import { qc as q } from "./db";
import { PNGS_BINS, resultScope } from "./students";
import { staffScope, type User } from "./session";
import { anyOf, pick, pickIf, picks } from "./multi";

/**
 * Unit page: one unit's subjects (e.g. Matematik = AM, DM, SM) by class, jurusan, sistem and student.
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

export const DIAG = `(select d.*, a.jurusan from v_diag d join aliran a on a.code = d.aliran)`;

/** One row per student × subject for the chosen exam, with the same columns whatever the exam. */
export function source(exam: Exam) {
  if (exam === "pspm")
    return `(select session, term, matric, student_name, class, aliran_label, jurusan, subject, unit, grade, ng,
                    tov_grade, tov_ng, etr_grade, etr_ng, score, band from v_result)`;
  return `(select d.session, d.term, d.matric, d.student_name, d.class, d.aliran_label, d.jurusan, d.subject, d.unit, d.grade, d.ng,
                  d.tov_grade, d.tov_ng, d.etr_grade, d.etr_ng, d.ng - d.tov_ng as score, b.code as band
           from ${DIAG} d
           left join (select code, min_score lo, lead(min_score) over (order by min_score) hi from achievement_band) b
             on d.ng - d.tov_ng >= b.lo and (b.hi is null or d.ng - d.tov_ng < b.hi)
           where d.test = ${exam === "d1" ? 1 : 2})`;
}

/** Every student × subject of the semester (from PSPM or diagnostic rows) with its TOV, so TOV analysis works before PSPM. */
const RCOLS = `session, term, matric, student_name, subject, unit, class, aliran_label, jurusan, tov_grade, tov_ng, etr_grade, etr_ng`;
/** Precomputed in the v_roster materialized view (refreshed with the others after every upload). */
export const ROSTER = `v_roster`;
void RCOLS;

/** Page-wide filters. $1 session · $2 term · $3 unit · $4 sistem · $5 subject · $6 jurusan (each of $4–$6: one or more, comma-joined; '' = all) */
export type Scope = { session: string; term: number; unit: string; sis: string; sub: string; jur: string };
const WHERE = `v.session = $1 and v.term = $2 and v.unit = $3 and ${anyOf("v.aliran_label", "$4")} and ${anyOf("v.subject", "$5")} and ${anyOf("v.jurusan", "$6")}`;
const args = (s: Scope) => [s.session, s.term, s.unit, s.sis, s.sub, s.jur];
const BM = `left join benchmark bm on bm.session = v.session and bm.term = v.term and bm.aliran_label = v.aliran_label and bm.subject = v.subject`;

/** Kekal A: students who started at TOV A and kept A in the exam. A % is only meaningful from 5 TOV A students. */
export const KEKAL = `count(*) filter (where v.tov_grade = 'A')::int tova, count(*) filter (where v.tov_grade = 'A' and v.grade = 'A')::int kekal`;
export const KEKAL_MIN = 5;
export type Kekal = { tova: number; kekal: number };

export type Measures = Kekal & {
  n: number; students: number; ng: string | null; bmkpm: string | null; pct_am: string | null; pct_fail: string | null;
  pct_etr: string | null; score: string | null; no_tov: number;
};
const MEASURES = `count(*)::int n, count(distinct v.matric)::int students, avg(v.ng) ng, avg(bm.ng_bmkpm) bmkpm,
  100.0 * avg((v.ng >= 3.67)::int) pct_am, 100.0 * avg((v.ng < 2)::int) pct_fail,
  100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
  avg(v.score) score, count(*) filter (where v.tov_ng is null)::int no_tov, ${KEKAL}`;

type ClassKey = { subject: string; aliran_label: string; jurusan: string; class: string; n: number };
export type PspmClass = ClassKey & Kekal & { ng: string | null; score: string | null; pct_am: string | null; pct_low: string | null };
export type TovClass = ClassKey & { ng: string | null; pct_am: string | null; pct_low: string | null; no_tov: number };
export type DiagClass = ClassKey & { d1: string | null; d2: string | null; n1: number; n2: number };
/** Mean NG by jurusan × sistem, with subtotals: jurusan or aliran_label null = all. */
export type Cell = { jurusan: string | null; aliran_label: string | null; ng: string | null; n: number };

export type JourneyRow = { subject: string | null; aliran_label: string | null; stage: "tov" | "d1" | "d2" | "pspm"; ng: string | null; n: number };
type LecKey = { id: number; code: string; name: string; visible: boolean; subject: string; classes: number; n: number };
export type LecPspm = LecKey & Kekal & { ng: string | null; score: string | null; pct_am: string | null; pct_low: string | null };
export type LecTov = LecKey & { ng: string | null; pct_am: string | null; pct_low: string | null; no_tov: number };
export type LecDiag = LecKey & { d1: string | null; d2: string | null };
const TEACH = `join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
  join staff st on st.id = tc.staff_id and st.active`;
export type PodiumRow = { id: number; code: string; name: string; n: number; ng: string | null; score: string | null; kekal: string | null };

/** Top three places by a value (2 d.p.); ties share a place, so a place can hold several lecturers. */
export function podium(rows: PodiumRow[], key: "ng" | "score" | "kekal") {
  const vals = [...new Set(rows.filter((r) => r[key] !== null).map((r) => Number(r[key])))].sort((a, b) => b - a).slice(0, 3);
  return vals.map((v, i) => ({ place: i + 1, value: v, who: rows.filter((r) => r[key] !== null && Number(r[key]) === v) }));
}

/** B- and below: NG 2.67 or less. */
const LOW = 2.67;
const CLASS_BY = `group by v.subject, v.aliran_label, v.class`;

/**
 * Sasaran and lonjakan belong to TOV → PSPM only; diagnostics give NG and grade shares, never sasaran or lonjakan.
 */
export async function loadUnit(s: Scope, user: User) {
  const a = args(s);
  const sc = staffScope(user, "st", 7);
  const kpiOf = (e: Exam) => q<Measures>(`select ${MEASURES} from ${source(e)} v ${BM} where ${WHERE}`, a).then((r) => r[0]);
  const [kpi, d1, d2, [kmk], [roster], journey, podium, lecPspm, lecTov, lecDiag, matrix, pspmClasses, tovClasses, diagClasses, tovCells, pspmCells] = await Promise.all([
    kpiOf("pspm"), kpiOf("d1"), kpiOf("d2"),
    // KMK reference: every unit, PSPM of the same semester
    q<{ score: string | null; pct_etr: string | null; pct_kekal: string | null }>(
      `select avg(v.score) score, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
              100.0 * avg((v.grade = 'A')::int) filter (where v.tov_grade = 'A') pct_kekal
       from v_result v where v.session = $1 and v.term = $2`, [s.session, s.term]),
    q<{ classes: number; students: number; tov_ng: string | null; no_tov: number; tov_am: string | null; tov_fail: string | null }>(
      `select count(distinct v.class)::int classes, count(distinct v.matric)::int students, avg(v.tov_ng) tov_ng,
              count(*) filter (where v.tov_ng is null)::int no_tov,
              100.0 * avg((v.tov_ng >= 3.67)::int) filter (where v.tov_ng is not null) tov_am,
              100.0 * avg((v.tov_ng < 2)::int) filter (where v.tov_ng is not null) tov_fail
       from ${ROSTER} v where ${WHERE}`, a),
    // Min NG from TOV through D1 and D2 to PSPM, per subject × sistem and for the whole selection (subject null)
    q<JourneyRow>(
      `select v.subject, v.aliran_label, v.stage, avg(v.ng) ng, count(*)::int n
       from (select session, term, unit, subject, aliran_label, jurusan, 'tov' stage, tov_ng ng from ${ROSTER} r where tov_ng is not null
             union all select session, term, unit, subject, aliran_label, jurusan, 'd' || test, ng from ${DIAG} d
             union all select session, term, unit, subject, aliran_label, jurusan, 'pspm', ng from v_result p) v
       where ${WHERE}
       group by grouping sets ((v.subject, v.aliran_label, v.stage), (v.stage))`, a),
    // Lecturers' PSPM results pooled over every class they teach in the selection (podium: names shown to celebrate)
    q<PodiumRow>(
      `select st.id, st.code, st.name, count(*)::int n, round(avg(v.ng), 2) ng, round(avg(v.score), 2) score,
              case when count(*) filter (where v.tov_grade = 'A') >= ${KEKAL_MIN}
                   then round(100.0 * avg((v.grade = 'A')::int) filter (where v.tov_grade = 'A'), 1) end kekal
       from v_result v
       join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
       join staff st on st.id = tc.staff_id and st.active
       where ${WHERE} group by st.id`, a),
    // Lecturer rankings: one row per lecturer × subject, all their classes pooled.
    // Names only where the viewer may see them (a lecturer sees only themself).
    q<LecPspm>(
      `select st.id, st.code, st.name, ${sc.sql} visible, v.subject, count(distinct v.class)::int classes, count(*)::int n,
              avg(v.ng) ng, avg(v.score) score, 100.0 * avg((v.ng >= 3.67)::int) pct_am, 100.0 * avg((v.ng <= ${LOW})::int) pct_low, ${KEKAL}
       from v_result v ${TEACH} where ${WHERE} group by st.id, v.subject`, [...a, ...sc.params]),
    q<LecTov>(
      `select st.id, st.code, st.name, ${sc.sql} visible, v.subject, count(distinct v.class)::int classes, count(*)::int n,
              avg(v.tov_ng) ng, 100.0 * avg((v.tov_ng >= 3.67)::int) filter (where v.tov_ng is not null) pct_am,
              100.0 * avg((v.tov_ng <= ${LOW})::int) filter (where v.tov_ng is not null) pct_low,
              count(*) filter (where v.tov_ng is null)::int no_tov
       from ${ROSTER} v ${TEACH} where ${WHERE} group by st.id, v.subject`, [...a, ...sc.params]),
    q<LecDiag>(
      `select st.id, st.code, st.name, ${sc.sql} visible, v.subject, count(distinct v.class)::int classes, count(distinct v.matric)::int n,
              avg(v.mark) filter (where v.test = 1) d1, avg(v.mark) filter (where v.test = 2) d2
       from ${DIAG} v ${TEACH} where ${WHERE} group by st.id, v.subject`, [...a, ...sc.params]),
    q<{ tov: string; grade: string; n: number }>(
      `select coalesce(v.tov_grade, '—') tov, v.grade, count(*)::int n from v_result v where ${WHERE} group by 1, 2`, a),
    q<PspmClass>(
      `select v.subject, v.aliran_label, min(v.jurusan) jurusan, v.class, count(*)::int n, avg(v.ng) ng, avg(v.score) score,
              100.0 * avg((v.ng >= 3.67)::int) pct_am, 100.0 * avg((v.ng <= ${LOW})::int) pct_low, ${KEKAL}
       from v_result v where ${WHERE} ${CLASS_BY}`, a),
    q<TovClass>(
      `select v.subject, v.aliran_label, min(v.jurusan) jurusan, v.class, count(*)::int n, avg(v.tov_ng) ng,
              100.0 * avg((v.tov_ng >= 3.67)::int) filter (where v.tov_ng is not null) pct_am,
              100.0 * avg((v.tov_ng <= ${LOW})::int) filter (where v.tov_ng is not null) pct_low,
              count(*) filter (where v.tov_ng is null)::int no_tov
       from ${ROSTER} v where ${WHERE} ${CLASS_BY}`, a),
    q<DiagClass>(
      `select v.subject, v.aliran_label, min(v.jurusan) jurusan, v.class, count(distinct v.matric)::int n,
              avg(v.mark) filter (where v.test = 1) d1, avg(v.mark) filter (where v.test = 2) d2,
              count(*) filter (where v.test = 1)::int n1, count(*) filter (where v.test = 2)::int n2
       from ${DIAG} v where ${WHERE} ${CLASS_BY}`, a),
    q<Cell>(`select v.jurusan, v.aliran_label, avg(v.tov_ng) ng, count(v.tov_ng)::int n from ${ROSTER} v where ${WHERE}
             group by grouping sets ((v.jurusan, v.aliran_label), (v.jurusan), (v.aliran_label), ())`, a),
    q<Cell>(`select v.jurusan, v.aliran_label, avg(v.ng) ng, count(*)::int n from v_result v where ${WHERE}
             group by grouping sets ((v.jurusan, v.aliran_label), (v.jurusan), (v.aliran_label), ())`, a),
  ]);
  return { kpi, d1, d2, kmk, roster, journey, podium, lecPspm, lecTov, lecDiag, matrix, pspmClasses, tovClasses, diagClasses, tovCells, pspmCells };
}

/** Rank rows within each subject by a value, highest first; ties (to 2 d.p.) share a rank. */
export function rankWithin<T extends { subject: string }>(rows: T[], value: (r: T) => number | null): (T & { rank: number })[] {
  const out: (T & { rank: number })[] = [];
  const v = (r: T) => { const x = value(r); return x === null ? -1e9 : Number(x.toFixed(2)); };
  for (const sub of [...new Set(rows.map((r) => r.subject))].sort()) {
    const raw = (r: T) => value(r) ?? -1e9;
    const g = rows.filter((r) => r.subject === sub).sort((a, b) => raw(b) - raw(a));
    g.forEach((r, i) => {
      const prev = i > 0 ? out[out.length - 1] : null;
      out.push({ ...r, rank: prev && v(prev) === v(r) ? prev.rank : i + 1 });
    });
  }
  return out;
}

/* ───────── Student list ───────── */

/** Student list filters. Every choice filter takes one or more values, comma-joined ('' = all). */
export type StudentFilter = {
  kelas: string; tov: string; pspm: string; st: string; band: string; pngs: string; pngk: string;
  /** Grade combination on TOV (gt) and on PSPM (gp): "4a", "3a" and/or full combinations such as "2A 1A- 1B+". */
  gt: string; gp: string;
  d1min: string; d1max: string; d2min: string; d2max: string;
};
export const ST_LABEL: Record<string, string> = { capai: "Capai sasaran", belum: "Tidak capai sasaran", tiada: "Tiada TOV", kekal: "Kekal A (TOV A → PSPM A)" };
/** Grade filter values beyond single grades. */
export const GRADE_GROUPS: Record<string, { label: string; test: (ng: string) => string }> = {
  semua: { label: "ada gred", test: (ng) => `${ng} is not null` },
  am: { label: "A dan A-", test: (ng) => `${ng} >= 3.67` },
  low: { label: "B- ke bawah", test: (ng) => `${ng} <= ${LOW}` },
  gagal: { label: "C- ke bawah (gagal)", test: (ng) => `${ng} < 2` },
};

/**
 * Grade combination of a student's four subjects in the semester (same rule as the Kecemerlangan page):
 * 4A = all four subjects A; 3A = near miss, exactly three A and one subject below A; lain = any other complete set of four grades.
 * Judged on the PSPM grades, or on the TOV grades (starting point, known before PSPM). Incomplete sets have no category.
 */
export const GAB = { "4a": "4A", "3a": "3A (near miss)", lain: "" } as const;
export type Gab = keyof typeof GAB;
/**
 * What a gabungan cell shows: "4A", "3A (near miss)", or for every other set of four grades the combination itself
 * (e.g. "2A 2A-"), never a "lain-lain" label. Empty when the viewer may not see all four subjects of such a student.
 */
export const gabText = (g: Gab | null, combo: string | null) => (!g ? "" : g === "lain" ? combo ?? "" : GAB[g]);
/** A full combination such as "3A 1A- 1B+" (counts, best grade first). */
const COMBO_RE = /^[1-4](A|A-|B\+|B|B-|C\+|C|C-|D\+|D|E|F|G)( [1-4](A|A-|B\+|B|B-|C\+|C|C-|D\+|D|E|F|G))*$/;
const gabValue = (x: string) => x === "4a" || x === "3a" || (COMBO_RE.test(x) && x !== "4A");
/** Label of one combination filter value. */
export const gabValueLabel = (x: string) => (x === "4a" ? "4A" : x === "3a" ? "3A (near miss)" : x);
/** "3A 1A-" → "A A A A-": the grade list the SQL builds, best first. */
const expand = (combo: string) => combo.split(" ").flatMap((part) => Array(Number(part[0])).fill(part.slice(1))).join(" ");

/**
 * Choices for the two combination filters: 4A, 3A (near miss), then every full combination found among the
 * semester's complete sets of four grades (other than 4A), best first. Counts are not shown.
 */
export async function comboOptions(session: string, term: number) {
  const list = (tbl: string, col: string) => q<{ grades: string; pts: number[] }>(
    `select grades, min(pts) pts from (
       select a9.matric, string_agg(a9.${col}, ' ' order by g9.point desc nulls last) grades,
              array_agg(coalesce(g9.point, 0)::float8 order by g9.point desc nulls last) pts
       from ${tbl} a9 left join grade_scale g9 on g9.grade = a9.${col}
       where a9.session = $1 and a9.term = $2 group by a9.matric having count(a9.${col}) = count(*) and count(*) = 4) x
     group by grades`, [session, term]);
  const opts = (rows: { grades: string; pts: number[] }[]) => [
    { value: "4a", label: "4A" }, { value: "3a", label: "3A (near miss)" },
    ...rows.filter((r) => r.grades !== "A A A A")
      .sort((a, b) => { for (let i = 0; i < 4; i++) if (a.pts[i] !== b.pts[i]) return b.pts[i] - a.pts[i]; return 0; })
      .map((r) => ({ value: comboText(r.grades), label: comboText(r.grades) })),
  ];
  const [tov, pspm] = await Promise.all([list(ROSTER, "tov_grade"), list("v_result", "grade")]);
  return { tov: opts(tov), pspm: opts(pspm) };
}
const gabCase = (n: string, a: string) => `case when ${n} <> 4 then null when ${a} = 4 then '4a' when ${a} = 3 then '3a' else 'lain' end`;

export function parseStudentFilter(sp: Record<string, string | string[] | undefined>): StudentFilter {
  const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const num = (v?: string | string[]) => { const x = one(v)?.trim(); return x && /^\d+(\.\d+)?$/.test(x) ? x : ""; };
  const bins = PNGS_BINS.map((_, i) => String(i));
  const short = (x: string) => x.length <= 30;
  // Older links used one combined filter: gab=pspm-4a / tov-3a
  const old = one(sp.gab)?.match(/^(pspm|tov)-(4a|3a)$/);
  return {
    kelas: pickIf(sp.kelas, short), tov: pickIf(sp.tov, short), pspm: pickIf(sp.pspm, short),
    st: pick(sp.st, ["capai", "belum", "tiada", "kekal"]), band: pickIf(sp.band, short),
    pngs: pick(sp.pngs, bins), pngk: pick(sp.pngk, bins),
    gt: pickIf(old?.[1] === "tov" ? old[2] : sp.gt, gabValue), gp: pickIf(old?.[1] === "pspm" ? old[2] : sp.gp, gabValue),
    d1min: num(sp.d1min), d1max: num(sp.d1max), d2min: num(sp.d2min), d2max: num(sp.d2max),
  };
}
export const hasStudentFilter = (f: StudentFilter) => Object.values(f).some(Boolean);

export type StudentRow = {
  matric: string; student_name: string; class: string; aliran_label: string; jurusan: string; subject: string;
  tov_grade: string | null; etr_grade: string | null; ng: string | null; score: string | null; band: string | null;
  d1: string | null; d1mark: string | null; d2: string | null; d2mark: string | null; pspm: string | null; pngs: string | null;
  pngk: string | null;
  /** Grade combination category from PSPM and from TOV (null = incomplete). */
  gab_pspm: Gab | null; gab_tov: Gab | null;
  /** Full combination, e.g. "3A 1B+", only when the viewer may see all four of the student's subjects (else null). */
  combo_pspm: string | null; combo_tov: string | null;
};

/**
 * Students of the unit matching the page filters and the student filters, one row per student × subject.
 * Every student of the semester is listed; sasaran status, lonjakan and band come from PSPM (empty before PSPM).
 */
export async function loadStudents(s: Scope, f: StudentFilter, user: User, limit?: number) {
  const cond: string[] = [];
  const params: unknown[] = args(s);
  // Visibility: only rows (student × subject) whose result this user may see. $7 = viewer id.
  const rs = resultScope(user, 7);
  params.push(...rs.params);
  cond.push(rs.sql);
  // All four subjects visible (for the full combination text)? Same rule, applied to every subject of the student.
  const allRs = resultScope(user, 7, { session: "a9.session", matric: "a9.matric", subject: "a9.subject" });
  const add = (sql: string, v: unknown) => { params.push(v); cond.push(sql.replace("?", `$${params.length}`)); };
  const P = (v: unknown) => { params.push(v); return `$${params.length}`; };
  // A filter with several choices keeps rows that match any of them
  const anyCond = (parts: string[]) => { if (parts.length) cond.push(`(${parts.join(" or ")})`); };
  const grade = (v: string, gradeCol: string, ngCol: string) => anyCond(picks(v).map((x) =>
    GRADE_GROUPS[x] ? GRADE_GROUPS[x].test(ngCol) : x === "tiada" ? `${gradeCol} is null` : `${gradeCol} = ${P(x)}`));
  if (f.kelas) cond.push(anyOf("v.class", P(f.kelas)));
  grade(f.tov, "v.tov_grade", "v.tov_ng");
  grade(f.pspm, "p.grade", "p.ng");
  const ST: Record<string, string> = { capai: "p.ng >= v.etr_ng", belum: "p.ng < v.etr_ng", tiada: "v.tov_ng is null", kekal: "(v.tov_grade = 'A' and p.grade = 'A')" };
  anyCond(picks(f.st).map((x) => ST[x]));
  if (f.band) cond.push(anyOf("p.band", P(f.band)));
  if (f.d1min) add("d1.mark >= ?", Number(f.d1min));
  if (f.d1max) add("d1.mark <= ?", Number(f.d1max));
  if (f.d2min) add("d2.mark >= ?", Number(f.d2min));
  if (f.d2max) add("d2.mark <= ?", Number(f.d2max));
  const bins = (v: string, col: string) => anyCond(picks(v).map((i) => `(${col} >= ${P(PNGS_BINS[Number(i)].lo)} and ${col} < ${P(PNGS_BINS[Number(i)].hi)})`));
  bins(f.pngs, "st.pngs");
  bins(f.pngk, "st.pngk");
  // Combination: a category (4A, 3A) matches every student; a full combination matches only students whose
  // four subjects this viewer may all see, since the match itself would show the grades of the others.
  const gab = (v: string, t: "gt" | "gp") => anyCond(picks(v).map((x) =>
    x === "4a" || x === "3a" ? `${t}.gab = ${P(x)}` : `(${t}.grades = ${P(expand(x))} and ${t}.full_view)`));
  gab(f.gt, "gt");
  gab(f.gp, "gp");
  const where = [WHERE, ...cond].join(" and ");
  const from = `from ${ROSTER} v
    left join v_diag d1 on d1.session = v.session and d1.term = v.term and d1.test = 1 and d1.matric = v.matric and d1.subject = v.subject
    left join v_diag d2 on d2.session = v.session and d2.term = v.term and d2.test = 2 and d2.matric = v.matric and d2.subject = v.subject
    left join v_result p on p.session = v.session and p.term = v.term and p.matric = v.matric and p.subject = v.subject
    left join student_term st on st.session = v.session and st.term = v.term and st.matric = v.matric
    left join gp on gp.matric = v.matric
    left join gt on gt.matric = v.matric
    where ${where}`;
  // Per-student combination over the four subjects of the semester: PSPM grades (v_result) and TOV grades (v_roster).
  // "full" is true when the viewer may see every subject of that student.
  const combo = (tbl: string, col: string) => `select a9.matric, ${gabCase("count(*)", `count(*) filter (where a9.${col} = 'A')`)} gab,
      string_agg(a9.${col}, ' ' order by g9.point desc nulls last) grades, bool_and(${allRs.sql}) full_view
    from ${tbl} a9 left join grade_scale g9 on g9.grade = a9.${col}
    where a9.session = $1 and a9.term = $2 group by a9.matric having count(a9.${col}) = count(*)`;
  const ctes = `with gp as (${combo("v_result", "grade")}), gt as (${combo(ROSTER, "tov_grade")})`;
  const [rows, [{ n }]] = await Promise.all([
    q<StudentRow & { grades_pspm: string | null; grades_tov: string | null; full_pspm: boolean | null; full_tov: boolean | null }>(
      `${ctes}
       select v.matric, v.student_name, v.class, v.aliran_label, v.jurusan, v.subject, v.tov_grade, v.etr_grade, p.ng, p.score, p.band,
              d1.grade d1, d1.mark d1mark, d2.grade d2, d2.mark d2mark, p.grade pspm, st.pngs, st.pngk,
              gp.gab gab_pspm, gt.gab gab_tov, gp.grades grades_pspm, gt.grades grades_tov, gp.full_view full_pspm, gt.full_view full_tov
       ${from} order by v.subject, v.class, v.student_name ${limit ? `limit ${Number(limit)}` : ""}`, params),
    q<{ n: number }>(`${ctes} select count(*)::int n ${from}`, params),
  ]);
  // Only the category leaves the server unless the viewer may see all four subjects of that student.
  const out: StudentRow[] = rows.map(({ grades_pspm, grades_tov, full_pspm, full_tov, ...r }) => ({
    ...r,
    combo_pspm: full_pspm && grades_pspm ? comboText(grades_pspm) : null,
    combo_tov: full_tov && grades_tov ? comboText(grades_tov) : null,
  }));
  return { rows: out, total: n };
}

/** "A A A- B+" (best first) → "2A 1A- 1B+". */
function comboText(grades: string) {
  const c = new Map<string, number>();
  for (const g of grades.split(" ")) c.set(g, (c.get(g) ?? 0) + 1);
  return [...c.entries()].map(([g, n]) => `${n}${g}`).join(" ");
}
