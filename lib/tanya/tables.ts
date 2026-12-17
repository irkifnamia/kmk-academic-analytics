/**
 * Tanya data: the tables the AI may query. Each is a WITH-table built here from the real tables and already limited to
 * what the viewer may see, using the same rules as the rest of the site:
 *  - student results: every signed-in user sees every student (lib/students.ts, decided 15/12/2026);
 *  - lecturers (pensyarah, pengajaran): staffScope in lib/session.ts (lecturer self only, KU own unit, KJ own jabatan,
 *    admin/Pengurusan all, Akses Pelajar none);
 *  - the demo session only for admin.
 * The AI's query is placed after these WITH-tables and runs with no schema on the search path, so it can only reach them.
 */
import { staffScope, type User } from "../session";
import { unrestricted } from "../students";

type Col = [name: string, about: string];
type Table = { name: string; about: string; cols: Col[]; sql: (demo: string, staff: string) => string; staff?: boolean };

const S = (alias: string) => `($1::boolean or ${alias}.session not like '%(demo)')`;

export const TABLES: Table[] = [
  {
    name: "keputusan", about: "PSPM results, one row per student per subject per exam (PSPM1 = Sem I/III, PSPM2 = Sem II/IV).",
    cols: [["sesi", "session, e.g. 2026/2027"], ["semester", "1 or 2"], ["peperiksaan", "PSPM1 or PSPM2"], ["no_matrik", "student matric number"],
      ["nama_pelajar", "student name"], ["jantina", "L or P"], ["kelas", "class code"], ["sistem", "SDS-1|2, SES-1|2 or SES-3|4"],
      ["program", "SDS or SES"], ["jurusan", "stream, e.g. SAINS HAYAT"], ["subjek", "2-letter subject code"], ["unit", "unit of the subject"],
      ["jabatan", "department of the subject"], ["kertas", "paper code, e.g. SB015"], ["gred", "PSPM grade A, A-, B+ ... F"],
      ["ng", "grade value (nilai gred) 0.00-4.00"], ["mata", "grade points 0-10"], ["lulus", "true when the grade is a pass"],
      ["gred_tov", "TOV (starting) grade"], ["ng_tov", "TOV grade value"], ["gred_sasaran", "target grade (ETR)"], ["ng_sasaran", "target grade value"],
      ["lonjakan", "ng minus ng_tov (value added)"], ["band", "achievement band code from lonjakan"]],
    sql: (d) => `select v.session as sesi, v.term as semester, v.exam as peperiksaan, v.matric as no_matrik, v.student_name as nama_pelajar,
      v.gender as jantina, v.class as kelas, v.aliran_label as sistem, v.programme as program, v.jurusan, v.subject as subjek, v.unit,
      v.jabatan, v.paper as kertas, v.grade as gred, v.ng, v.point as mata, g.is_pass as lulus, v.tov_grade as gred_tov, v.tov_ng as ng_tov,
      v.etr_grade as gred_sasaran, v.etr_ng as ng_sasaran, v.score as lonjakan, v.band
      from public.v_result v left join public.grade_scale g on g.grade = v.grade where ${d}`,
  },
  {
    name: "pngs", about: "Semester grade point average (PNGS) and cumulative (PNGK), one row per student per semester.",
    cols: [["sesi", ""], ["semester", ""], ["no_matrik", ""], ["nama_pelajar", ""], ["kelas", ""], ["sistem", ""], ["program", ""], ["jurusan", ""],
      ["pngs", "0.00-4.00"], ["pngk", "0.00-4.00"]],
    sql: (d) => `select st.session as sesi, st.term as semester, st.matric as no_matrik, s.name as nama_pelajar, e.class as kelas,
      a.label as sistem, a.programme as program, a.jurusan, st.pngs, st.pngk
      from public.student_term st join public.student s on s.matric = st.matric
      left join public.enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
      left join public.aliran a on a.code = e.aliran where ${d}`,
  },
  {
    name: "diagnostik", about: "Diagnostic test marks (Diagnostik 1, 2, 3 each semester), one row per student per subject per test.",
    cols: [["sesi", ""], ["semester", ""], ["ujian", "1, 2 or 3"], ["no_matrik", ""], ["nama_pelajar", ""], ["jantina", ""], ["kelas", ""], ["sistem", ""],
      ["program", ""], ["jurusan", ""], ["subjek", ""], ["unit", ""], ["markah", "mark in % (0-100)"], ["gred", "grade from the mark"], ["ng", ""],
      ["lulus", "true when the grade is a pass"], ["gred_tov", ""], ["ng_tov", ""], ["gred_sasaran", ""], ["ng_sasaran", ""]],
    sql: (d) => `select v.session as sesi, v.term as semester, v.test as ujian, v.matric as no_matrik, v.student_name as nama_pelajar,
      v.gender as jantina, v.class as kelas, v.aliran_label as sistem, v.programme as program, a.jurusan, v.subject as subjek, v.unit,
      v.mark as markah, v.grade as gred, v.ng, v.is_pass as lulus, v.tov_grade as gred_tov, v.tov_ng as ng_tov,
      v.etr_grade as gred_sasaran, v.etr_ng as ng_sasaran
      from public.v_diag v left join public.aliran a on a.code = v.aliran where ${d}`,
  },
  {
    name: "tov", about: "Every student x subject of a semester with TOV and target grade (also students with no PSPM result yet).",
    cols: [["sesi", ""], ["semester", ""], ["no_matrik", ""], ["nama_pelajar", ""], ["kelas", ""], ["sistem", ""], ["jurusan", ""], ["subjek", ""], ["unit", ""],
      ["gred_tov", "null = no TOV"], ["ng_tov", ""], ["gred_sasaran", ""], ["ng_sasaran", ""]],
    sql: (d) => `select v.session as sesi, v.term as semester, v.matric as no_matrik, v.student_name as nama_pelajar, v.class as kelas,
      v.aliran_label as sistem, v.jurusan, v.subject as subjek, v.unit, v.tov_grade as gred_tov, v.tov_ng as ng_tov,
      v.etr_grade as gred_sasaran, v.etr_ng as ng_sasaran from public.v_roster v where ${d}`,
  },
  {
    name: "pelajar", about: "Students enrolled each semester (count students here, not in keputusan, when a student has no result yet).",
    cols: [["sesi", ""], ["semester", ""], ["no_matrik", ""], ["nama_pelajar", ""], ["jantina", ""], ["kelas", ""], ["sistem", ""], ["program", ""], ["jurusan", ""]],
    sql: (d) => `select e.session as sesi, e.term as semester, e.matric as no_matrik, s.name as nama_pelajar, s.gender as jantina,
      e.class as kelas, a.label as sistem, a.programme as program, a.jurusan
      from public.enrolment e join public.student s on s.matric = e.matric join public.aliran a on a.code = e.aliran where ${d}`,
  },
  {
    name: "pengajaran", staff: true,
    about: "Who teaches which class and subject each semester. Join to keputusan on sesi, semester, kelas, subjek for a lecturer's results. Holds only the lecturers this user may see.",
    cols: [["sesi", ""], ["semester", ""], ["kelas", ""], ["subjek", ""], ["kod_pensyarah", "lecturer code"], ["nama_pensyarah", "lecturer name"], ["unit_pensyarah", "lecturer's unit"]],
    sql: (d, st) => `select t.session as sesi, t.term as semester, t.class as kelas, t.subject as subjek, s.code as kod_pensyarah,
      s.name as nama_pensyarah, s.unit as unit_pensyarah
      from public.teaching t join public.staff s on s.id = t.staff_id where ${d} and ${st}`,
  },
  {
    name: "pensyarah", staff: true, about: "Lecturers this user may see.",
    cols: [["kod_pensyarah", ""], ["nama_pensyarah", ""], ["unit", ""], ["jabatan", ""]],
    sql: (_d, st) => `select s.code as kod_pensyarah, s.name as nama_pensyarah, s.unit, u.jabatan
      from public.staff s left join public.unit u on u.code = s.unit where s.active and s.role <> 'akses_pelajar' and ${st}`,
  },
  {
    name: "penanda_aras", about: "National benchmark (BMKPM) mean grade value per subject and sistem.",
    cols: [["sesi", ""], ["semester", ""], ["sistem", ""], ["subjek", ""], ["ng_bmkpm", "benchmark mean grade value"]],
    sql: (d) => `select b.session as sesi, b.term as semester, b.aliran_label as sistem, b.subject as subjek, b.ng_bmkpm
      from public.benchmark b where ${d}`,
  },
  {
    name: "subjek", about: "Subjects with their unit and department.",
    cols: [["subjek", ""], ["unit", ""], ["jabatan", ""], ["dikira", "false = not analysed"]],
    sql: () => `select s.code as subjek, s.unit, u.jabatan, s.counted as dikira from public.subject s left join public.unit u on u.code = s.unit`,
  },
  {
    name: "skala_gred", about: "PSPM grade scale.",
    cols: [["gred", ""], ["ng", ""], ["mata", ""], ["lulus", ""]],
    sql: () => `select grade as gred, ng, point as mata, is_pass as lulus from public.grade_scale`,
  },
  {
    name: "sesi", about: "Sessions.", cols: [["sesi", ""], ["semasa", "true for the current session"]],
    sql: (d) => `select code as sesi, is_current as semasa from public.academic_session where ${d.replace(".session", ".code")}`,
  },
];

/** The WITH-tables for this user, and their parameters ($1 = may see the demo session, $2 = lecturer scope). */
export function scopedTables(u: User, demo: boolean): { cte: string; params: unknown[] } {
  // Student results are open to every signed-in user today. If a narrower rule returns, Tanya data must apply it here first.
  if (!unrestricted(u)) throw new Error("Tanya data belum menyokong had paparan keputusan pelajar.");
  const raw = staffScope(u, "s", 2);
  // staffScope names the unit table without a schema; the AI's query runs with no schema on the search path.
  const sc = { ...raw, sql: raw.sql.replace(/\bfrom unit\b/g, "from public.unit") };
  const parts = TABLES.map((t) => {
    const alias = t.name === "sesi" ? "academic_session" : t.name === "pengajaran" ? "t" : t.name === "pngs" ? "st" : t.name === "pelajar" ? "e" : t.name === "penanda_aras" ? "b" : "v";
    return `${t.name} as (${t.sql(S(alias), sc.sql)})`;
  });
  return { cte: parts.join(",\n"), params: [demo, ...sc.params] };
}

/** The AI's query placed after the WITH-tables, cut to `limit` rows (one extra row tells the page there were more). */
export function wrapQuery(cte: string, sql: string, limit: number) {
  return `with ${cte}\nselect * from (\n${sql}\n) as jawapan limit ${limit + 1}`;
}

/** Table descriptions for the AI. */
export function tablesDoc(u: User): string {
  return TABLES.map((t) => {
    const none = t.staff && u.role === "akses_pelajar" ? " (EMPTY for this user: no lecturer data)" : "";
    return `${t.name}: ${t.about}${none}\n` + t.cols.map(([c, a]) => `  - ${c}${a ? `: ${a}` : ""}`).join("\n");
  }).join("\n");
}
