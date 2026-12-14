import "server-only";
import { qc as q } from "./db";
import type { SlipRow } from "@/components/PdpSlip";

export type StaffSlipRow = SlipRow & { staff_id: number };

/**
 * Rows behind the official PdP slips for one or more lecturers.
 * pencapaian: PSPM results. perancangan: class lists and SPM grades, so it works before any PSPM result exists.
 * units: only subjects of these units (null = all).
 */
export function slipRows(kind: "pencapaian" | "perancangan", session: string, term: number, staffIds: number[] | null, units: string[] | null = null) {
  return kind === "pencapaian"
    ? q<StaffSlipRow>(
      `select v.staff_id, v.subject, v.paper, v.unit, v.class, v.aliran_label, v.tov_grade, v.etr_grade, v.grade, v.tov_ng, v.etr_ng, v.ng
       from v_lecturer v where v.session = $1 and v.term = $2 and ($3::int[] is null or v.staff_id = any($3)) and ($4::text[] is null or v.unit = any($4))
       order by v.staff_id, v.subject, v.class`, [session, term, staffIds, units])
    : q<StaffSlipRow>(
      `select tc.staff_id, tc.subject, (select min(p.code) from paper p where p.subject = tc.subject and p.term = tc.term) paper, sub.unit,
              e.class, a.label aliran_label, tv.grade tov_grade, ge.grade etr_grade, null::text grade,
              -- where the TOV should come from (shown when it is missing)
              case when tc.term = 2 then 'PSPM I / III' when a.jurusan in ('PERAKAUNAN', 'SAINS KOMPUTER') or tc.subject in ('SC', 'DC')
                   then 'Diagnostik 1' else 'SPM' end tov_src,
              gt.ng tov_ng, ge.ng etr_ng, null::numeric ng
       from teaching tc
       join enrolment e on e.session = tc.session and e.term = tc.term and e.class = tc.class
       join aliran a on a.code = e.aliran
       join subject sub on sub.code = tc.subject and sub.counted
       left join v_tov tv on tv.session = tc.session and tv.term = tc.term and tv.matric = e.matric and tv.subject = tc.subject
       left join grade_scale gt on gt.grade = tv.grade
       left join grade_scale ge on ge.point = least(gt.point + 1, 10) and gt.point is not null
       where tc.session = $1 and tc.term = $2 and ($3::int[] is null or tc.staff_id = any($3)) and ($4::text[] is null or sub.unit = any($4))
       order by tc.staff_id, tc.subject, e.class`, [session, term, staffIds, units]);
}
