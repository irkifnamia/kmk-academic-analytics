import "server-only";
import { q } from "./db";

/**
 * XPRO awards, worked out per lecturer for one subject and one sistem (aliran label) in one PSPM.
 * A lecturer's result pools every student they teach in that subject and sistem.
 *  - Anugerah 1 (bmkpm): lecturer's min NG is above the BMKPM (national) min NG for the same subject and sistem.
 *  - Anugerah 2 (top5): lecturer's min NG (2 d.p.) is among the five highest values in that subject and sistem.
 *    Ties share a rank, so more than five lecturers can receive it.
 */
export type AwardRow = {
  staff_id: number; code: string; name: string; unit: string | null;
  subject: string; aliran_label: string; n: number; classes: number;
  ng: string; bmkpm: string | null; rank: number; of: number;
  bmkpm_award: boolean; top5: boolean;
};

export const SISTEM: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
export const SISTEM_ORDER = ["SDS-1|2", "SES-1|2", "SES-3|4"];

/** units: limit to subjects of these units (null = all). Ranks are always among all lecturers of the subject and sistem. */
export async function lecturerAwards(session: string, term: number, staffId?: number, units: string[] | null = null): Promise<AwardRow[]> {
  return q<AwardRow>(
    `with lr as (
       select staff_id, subject, aliran_label, count(distinct matric)::int n, count(distinct class)::int classes, round(avg(ng), 2) ng
       from v_lecturer where session = $1 and term = $2 group by 1, 2, 3),
     ranked as (
       select lr.*, dense_rank() over (partition by subject, aliran_label order by ng desc)::int rank,
              count(*) over (partition by subject, aliran_label)::int "of"
       from lr)
     select r.staff_id, st.code, st.name, st.unit, r.subject, r.aliran_label, r.n, r.classes, r.ng, bm.ng_bmkpm bmkpm, r.rank, r."of",
            coalesce(r.ng > bm.ng_bmkpm, false) bmkpm_award, r.rank <= 5 top5
     from ranked r join staff st on st.id = r.staff_id
     left join benchmark bm on bm.session = $1 and bm.term = $2 and bm.subject = r.subject and bm.aliran_label = r.aliran_label
     join subject sb on sb.code = r.subject
     where ($3::int is null or r.staff_id = $3) and ($4::text[] is null or sb.unit = any($4))
     order by r.subject, array_position(array['SDS-1|2','SES-1|2','SES-3|4'], r.aliran_label), r.rank, st.code`,
    [session, term, staffId ?? null, units]);
}
