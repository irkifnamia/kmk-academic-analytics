import "server-only";
import { qc as q } from "./db";
import { anyOf } from "./multi";

/**
 * Trend page data. Every query follows the same filters (comma-joined choices, empty = all):
 *   sis = sistem (aliran label), jur = jurusan, u = unit, sub = subject.
 * Subject figures (NG, capai sasaran, diagnostik) keep only the chosen subjects.
 * Student figures (PNGS) are per student: sistem and jurusan pick the students, and unit / subjek keep students
 * who sit one of the chosen subjects (or a subject of the chosen units) in that semester, as on the PSPM page.
 * Like the PSPM page these are college-wide totals with no names, so every role sees the same figures;
 * the subject links lead to the student list, which keeps its own visibility rules.
 * Parameters: $1 the session (or the list of sessions), then $2 sis, $3 jur, $4 u, $5 sub.
 */
export type TrendFilter = { sis: string; jur: string; u: string; sub: string };

/** Subject rows: an alias of v_result (or any row with aliran_label, jurusan, unit, subject). */
export const resultWhere = (v: string, jurusan = `${v}.jurusan`) =>
  `${anyOf(`${v}.aliran_label`, "$2")} and ${anyOf(jurusan, "$3")} and ${anyOf(`${v}.unit`, "$4")} and ${anyOf(`${v}.subject`, "$5")}`;

/** Student rows: student_term alias st joined to aliran alias a for that semester. */
export const studentWhere = (st: string, a: string) =>
  `${anyOf(`${a}.label`, "$2")} and ${anyOf(`${a}.jurusan`, "$3")}
   and (($4 = '' and $5 = '') or exists (select 1 from v_result r7 where r7.session = ${st}.session and r7.term = ${st}.term and r7.matric = ${st}.matric
        and ${anyOf("r7.unit", "$4")} and ${anyOf("r7.subject", "$5")}))`;

const BAND = (col: string) => `case when ${col} < 3 then 0 when ${col} < 3.5 then 1 when ${col} < 3.75 then 2 when ${col} < 4 then 3 else 4 end`;

export async function loadTrend(session: string, trend: string[], f: TrendFilter) {
  const F = [f.sis, f.jur, f.u, f.sub];
  const one = [session, ...F], many = [trend, ...F];
  const ST = (st: string, e: string, a: string) =>
    `join enrolment ${e} on ${e}.session = ${st}.session and ${e}.term = ${st}.term and ${e}.matric = ${st}.matric join aliran ${a} on ${a}.code = ${e}.aliran`;

  const seriesP = q<{ session: string; term: number; n: number; pngs: string; pct4: string; ng: string | null; pct_etr: string | null }>(
    `select st.session, st.term, count(*)::int n, avg(st.pngs) pngs, 100.0 * avg((st.pngs >= 4)::int) pct4,
            (select avg(v.ng) from v_result v where v.session = st.session and v.term = st.term and ${resultWhere("v")}) ng,
            (select 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) from v_result v
              where v.session = st.session and v.term = st.term and ${resultWhere("v")}) pct_etr
     from student_term st ${ST("st", "e", "a")}
     where st.session = any($1) and ${studentWhere("st", "a")} group by st.session, st.term order by st.session, st.term`, many);
  const byProgP = q<{ session: string; term: number; label: string; pngs: string }>(
    `select st.session, st.term, a.label, avg(st.pngs) pngs from student_term st ${ST("st", "e", "a")}
     where st.session = any($1) and ${studentWhere("st", "a")} group by 1, 2, 3 order by 1, 2`, many);
  const subjP = q<{ subject: string; aliran_label: string; ng1: string | null; ng2: string | null; etr1: string | null; etr2: string | null }>(
    `select v.subject, v.aliran_label,
            avg(v.ng) filter (where v.term = 1) ng1, avg(v.ng) filter (where v.term = 2) ng2,
            100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.term = 1 and v.etr_ng is not null) etr1,
            100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.term = 2 and v.etr_ng is not null) etr2
     from v_result v where v.session = $1 and ${resultWhere("v")} group by v.subject, v.aliran_label order by v.aliran_label, v.subject`, one);
  const acrossP = q<{ subject: string; aliran_label: string; session: string; ng: string }>(
    `select v.subject, v.aliran_label, v.session, avg(v.ng) ng from v_result v
     where v.session = any($1) and ${resultWhere("v")}
       and (v.term = 2 or not exists (select 1 from result r where r.session = v.session and r.exam = 'PSPM2'))
     group by v.subject, v.aliran_label, v.session`, many);
  const moveP = q<{ b1: number; b2: number; n: number }>(
    `select ${BAND("st.pngs")} b1, ${BAND("b.pngs")} b2, count(*)::int n
     from student_term st ${ST("st", "e", "a")} join student_term b on b.session = st.session and b.matric = st.matric and b.term = 2
     where st.session = $1 and st.term = 1 and ${studentWhere("st", "a")} group by 1, 2`, one);
  // Diagnostic journey within the session: D1 → D2 (→ D3) → PSPM for each semester, by programme (min NG) and overall (% lulus)
  const journeyP = q<{ term: number; step: string; label: string | null; ng: string | null; pass: string | null }>(
    `select d.term, 'D' || d.test step, d.aliran_label label, avg(d.ng) ng, 100.0 * avg(d.is_pass::int) pass
     from v_diag d join aliran a on a.code = d.aliran where d.session = $1 and ${resultWhere("d", "a.jurusan")}
     group by grouping sets ((d.term, d.test, d.aliran_label), (d.term, d.test))
     union all
     select v.term, 'P' step, v.aliran_label label, avg(v.ng) ng, 100.0 * avg((v.ng >= 2)::int) pass
     from v_result v where v.session = $1 and ${resultWhere("v")} group by grouping sets ((v.term, v.aliran_label), (v.term))`, one);
  const [series, byProg, subj, across, move, journey] = await Promise.all([seriesP, byProgP, subjP, acrossP, moveP, journeyP]);
  return { series, byProg, subj, across, move, journey };
}

/** Units and subjects that have results in the session, for the Unit and Subjek filters. */
export const trendChoices = (session: string) =>
  q<{ subject: string; unit: string }>(`select distinct subject, unit from v_result where session = $1 and unit is not null order by subject`, [session]);
