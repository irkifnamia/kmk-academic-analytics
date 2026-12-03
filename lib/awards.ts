import "server-only";
import { q } from "./db";

/**
 * XPRO awards, worked out per lecturer for one subject and one sistem (aliran label) in one PSPM.
 * A lecturer's result pools every student they teach in that subject and sistem.
 *  - EMAS:     lecturer's min NG is above the BMKPM (national) min NG for the same subject and sistem.
 *  - OPAL:     lecturer's lonjakan min (NG PSPM − NG TOV, 2 d.p.) is in band A or A* (Cemerlang).
 *  - AMETHYST: PSPM Sem II / IV only: lonjakan min in band B (Sangat Baik), i.e. reached lonjakan but below OPAL.
 *  - SAPPHIRE: lecturer's min NG (2 d.p.) is among the five highest values in that subject and sistem.
 *              Ties share a rank, so more than five lecturers can receive it.
 */
export type AwardRow = {
  staff_id: number; code: string; name: string; unit: string | null;
  subject: string; aliran_label: string; n: number; classes: number;
  ng: string; bmkpm: string | null; rank: number; of: number;
  lonjakan: string | null; band: string | null;
  emas: boolean; opal: boolean; amethyst: boolean; sapphire: boolean;
};

export type AwardKind = "emas" | "opal" | "amethyst" | "sapphire";
export const AWARD_KINDS: AwardKind[] = ["emas", "opal", "amethyst", "sapphire"];
/** Awards given in this PSPM: Amethyst only in Sem II / IV. */
export const awardsFor = (term: number): AwardKind[] => (term === 2 ? AWARD_KINDS : AWARD_KINDS.filter((k) => k !== "amethyst"));
export const AWARD_NAME: Record<AwardKind, string> = { emas: "Emas", opal: "Opal", amethyst: "Amethyst", sapphire: "Sapphire" };
export const AWARD_RULE: Record<AwardKind, string> = {
  emas: "Melepasi min BMKPM",
  opal: "Lonjakan cemerlang (A / A*)",
  amethyst: "Mencapai lonjakan (B)",
  sapphire: "5 min NG tertinggi",
};

export const SISTEM: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
export const SISTEM_ORDER = ["SDS-1|2", "SES-1|2", "SES-3|4"];

/** units: limit to subjects of these units (null = all). Ranks are always among all lecturers of the subject and sistem. */
export async function lecturerAwards(session: string, term: number, staffId?: number, units: string[] | null = null): Promise<AwardRow[]> {
  return q<AwardRow>(
    `with lr as (
       select staff_id, subject, aliran_label, count(distinct matric)::int n, count(distinct class)::int classes,
              round(avg(ng), 2) ng, round(avg(score), 2) lonjakan
       from v_lecturer where session = $1 and term = $2 group by 1, 2, 3),
     ranked as (
       select lr.*, dense_rank() over (partition by subject, aliran_label order by ng desc)::int rank,
              count(*) over (partition by subject, aliran_label)::int "of",
              (select b.code from achievement_band b where lr.lonjakan is not null and b.min_score <= lr.lonjakan order by b.min_score desc limit 1) band
       from lr)
     select r.staff_id, st.code, st.name, st.unit, r.subject, r.aliran_label, r.n, r.classes, r.ng, bm.ng_bmkpm bmkpm, r.rank, r."of",
            r.lonjakan, r.band,
            coalesce(r.ng > bm.ng_bmkpm, false) emas,
            coalesce(r.band in ('A', 'A*'), false) opal,
            coalesce($2::int = 2 and r.band = 'B', false) amethyst,
            r.rank <= 5 sapphire
     from ranked r join staff st on st.id = r.staff_id
     left join benchmark bm on bm.session = $1 and bm.term = $2 and bm.subject = r.subject and bm.aliran_label = r.aliran_label
     join subject sb on sb.code = r.subject
     where ($3::int is null or r.staff_id = $3) and ($4::text[] is null or sb.unit = any($4))
     order by r.subject, array_position(array['SDS-1|2','SES-1|2','SES-3|4'], r.aliran_label), r.rank, st.code`,
    [session, term, staffId ?? null, units]);
}

export const hasAward = (r: AwardRow) => r.emas || r.opal || r.amethyst || r.sapphire;

/** The classes behind each lecturer's award figures: per lecturer × subject × sistem × class. */
export type AwardClassRow = { staff_id: number; subject: string; aliran_label: string; class: string; n: number; ng: string; lonjakan: string | null };
export async function awardClasses(session: string, term: number, units: string[] | null = null): Promise<AwardClassRow[]> {
  return q<AwardClassRow>(
    `select v.staff_id, v.subject, v.aliran_label, v.class, count(distinct v.matric)::int n, round(avg(v.ng), 2) ng, round(avg(v.score), 2) lonjakan
     from v_lecturer v join subject sb on sb.code = v.subject
     where v.session = $1 and v.term = $2 and ($3::text[] is null or sb.unit = any($3))
     group by 1, 2, 3, 4 order by 1, 2, 3, 4`, [session, term, units]);
}
