import "server-only";
import { qc as q } from "./db";
import { ROSTER } from "./unit";
import { anyOf } from "./multi";

/**
 * TOV page: the starting grades of a semester (SPM, Diagnostik 1 or PSPM I / III, see v_tov),
 * one row per student × subject taken that semester, whether or not PSPM is out.
 */
export type TovScope = { session: string; term: number; sis: string; jur: string; unit: string };
/** $3 sistem · $4 jurusan · $5 unit: one or more, comma-joined ('' = all). */
const W = `v.session = $1 and v.term = $2 and ${anyOf("v.aliran_label", "$3")} and ${anyOf("v.jurusan", "$4")} and ${anyOf("v.unit", "$5")}`;
const FROM = `from ${ROSTER} v
  left join v_tov t on t.session = v.session and t.term = v.term and t.matric = v.matric and t.subject = v.subject
  join enrolment e on e.session = v.session and e.term = v.term and e.matric = v.matric`;
const LOW = 2.67;
const M = `count(*)::int n, count(distinct v.matric)::int students, avg(v.tov_ng) ng,
  100.0 * avg((v.tov_grade = 'A')::int) filter (where v.tov_ng is not null) pct_a,
  100.0 * avg((v.tov_ng >= 3.67)::int) filter (where v.tov_ng is not null) pct_am,
  100.0 * avg((v.tov_ng <= ${LOW})::int) filter (where v.tov_ng is not null) pct_low,
  count(*) filter (where v.tov_ng is null)::int no_tov`;

export type TovM = { n: number; students: number; ng: string | null; pct_a: string | null; pct_am: string | null; pct_low: string | null; no_tov: number };
export type TovSubject = TovM & { subject: string; aliran_label: string; unit: string; grades: Record<string, number> | null; sources: Record<string, number> | null };
export type TovAliran = TovM & { aliran: string; jurusan: string; label: string };
export type TovCell = { jurusan: string | null; aliran_label: string | null; ng: string | null; n: number };

export async function loadTov(s: TovScope) {
  const a = [s.session, s.term, s.sis, s.jur, s.unit];
  const [[k], subjects, aliran, cells] = await Promise.all([
    q<TovM>(`select ${M} ${FROM} where ${W}`, a),
    q<TovSubject>(
      `with g as (select v.subject, v.aliran_label, min(v.unit) unit, ${M} ${FROM} where ${W} group by 1, 2),
            gr as (select subject, aliran_label, jsonb_object_agg(grade, c) grades from
                    (select v.subject, v.aliran_label, v.tov_grade grade, count(*) c ${FROM} where ${W} and v.tov_grade is not null group by 1, 2, 3) x group by 1, 2),
            sr as (select subject, aliran_label, jsonb_object_agg(src, c) sources from
                    (select v.subject, v.aliran_label, coalesce(t.source, 'Tiada') src, count(*) c ${FROM} where ${W} group by 1, 2, 3) x group by 1, 2)
       select g.*, gr.grades, sr.sources from g left join gr using (subject, aliran_label) left join sr using (subject, aliran_label)
       order by g.aliran_label, g.unit, g.subject`, a),
    q<TovAliran>(
      `select e.aliran, min(v.jurusan) jurusan, min(v.aliran_label) label, ${M} ${FROM} where ${W} group by e.aliran order by e.aliran`, a),
    q<TovCell>(
      `select v.jurusan, v.aliran_label, avg(v.tov_ng) ng, count(v.tov_ng)::int n ${FROM} where ${W}
       group by grouping sets ((v.jurusan, v.aliran_label), (v.jurusan), (v.aliran_label), ())`, a),
  ]);
  return { k, subjects, aliran, cells };
}
