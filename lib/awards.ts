import "server-only";
import { qc as q } from "./db";

/**
 * XPRO awards, worked out per lecturer for one subject and one sistem (aliran label) in one PSPM.
 * A lecturer's result pools every student they teach in that subject and sistem.
 *  - EMAS:     lecturer's min NG is above the BMKPM (national) min NG for the same subject and sistem.
 *  - OPAL:     lecturer's lonjakan min (NG PSPM − NG TOV, 2 d.p.) is in band A or A* (Cemerlang).
 *  - AMETHYST: PSPM Sem II / IV only: lonjakan min in band B (Sangat Baik), i.e. reached lonjakan but below OPAL.
 *  - SAPPHIRE (kelompok min tertinggi): judged separately for each jurusan (Hayat, Fizikal, Teknologi, Komputer, Perakaunan)
 *              within a subject and sistem, on the lecturer's min NG over their students of that jurusan (2 d.p.).
 *              The top 5 lecturers (SDS and SES 3|4) or top 3 (SES 1|2), counted as lecturers, not as distinct values:
 *              ranks are 1, 1, 3, 4 … (ties share a rank and skip the next), and rank ≤ 5 (or ≤ 3) wins, so anyone tied
 *              with the 5th (3rd) lecturer also wins. A lecturer can win it in several jurusan.
 */
export type AwardRow = {
  staff_id: number; code: string; name: string; unit: string | null;
  subject: string; aliran_label: string; n: number; classes: number;
  ng: string; bmkpm: string | null;
  /** Best (lowest) Sapphire rank over the lecturer's jurusan categories, and that category's size. */
  rank: number; of: number;
  /** Sapphire categories: one per jurusan the lecturer teaches in this subject and sistem. */
  sap: SapCat[];
  lonjakan: string | null; band: string | null;
  emas: boolean; opal: boolean; amethyst: boolean; sapphire: boolean;
};

export type SapCat = { jurusan: string; n: number; ng: string; rank: number; of: number; won: boolean };

/** Short jurusan names used in Sapphire categories. */
export const JURUSAN: Record<string, string> = {
  "SAINS HAYAT": "Hayat", "SAINS FIZIKAL": "Fizikal", "SAINS TEKNOLOGI": "Teknologi", "SAINS KOMPUTER": "Komputer", PERAKAUNAN: "Perakaunan",
};
export const JURUSAN_ORDER = ["SAINS HAYAT", "SAINS FIZIKAL", "SAINS TEKNOLOGI", "SAINS KOMPUTER", "PERAKAUNAN"];
export const jur = (j: string) => JURUSAN[j] ?? j;
/**
 * Jurusan filter for XPRO: keep lecturers who teach students of that jurusan, and narrow Sapphire to that jurusan's category.
 * Emas, Opal and Amethyst are still judged on all of the lecturer's students in the subject and sistem.
 */
export function byJurusan(rows: AwardRow[], jr: string): AwardRow[] {
  if (!jr) return rows;
  const want = jr.split(",");
  return rows.filter((r) => r.sap.some((c) => want.includes(c.jurusan))).map((r) => {
    const sap = r.sap.filter((c) => want.includes(c.jurusan));
    return { ...r, sap, sapphire: sap.some((c) => c.won), rank: sap[0]?.rank ?? r.rank, of: sap[0]?.of ?? r.of };
  });
}
/** "Hayat 2/15 · Fizikal 4/10" */
export const sapText = (r: AwardRow) => r.sap.map((c) => `${jur(c.jurusan)} ${c.rank}/${c.of}`).join(" · ");
/** One label per Sapphire category won, e.g. ["Sapphire Hayat #1", "Sapphire Teknologi #3"]. */
export const sapLabels = (r: AwardRow) => r.sap.filter((c) => c.won).map((c) => `Sapphire ${jur(c.jurusan)} #${c.rank}`);
/** Every award a row won, Sapphire split by jurusan. */
export const awardLabels = (r: AwardRow, kinds: AwardKind[]) =>
  kinds.flatMap((k) => (!r[k] ? [] : k === "sapphire" ? sapLabels(r) : [AWARD_NAME[k]]));

export type AwardKind = "emas" | "opal" | "amethyst" | "sapphire";
export const AWARD_KINDS: AwardKind[] = ["emas", "opal", "amethyst", "sapphire"];
/** Awards given in this PSPM: Amethyst only in Sem II / IV. */
export const awardsFor = (term: number): AwardKind[] => (term === 2 ? AWARD_KINDS : AWARD_KINDS.filter((k) => k !== "amethyst"));
export const AWARD_NAME: Record<AwardKind, string> = { emas: "Emas", opal: "Opal", amethyst: "Amethyst", sapphire: "Sapphire" };
export const AWARD_RULE: Record<AwardKind, string> = {
  emas: "Melepasi min BMKPM",
  opal: "Lonjakan cemerlang (A / A*)",
  amethyst: "Mencapai lonjakan (B)",
  sapphire: "Kelompok min tertinggi setiap jurusan",
};
/** How many lecturers Sapphire takes per jurusan (more when tied with the last place). */
export const SAP_TOP = (aliranLabel: string) => (aliranLabel === "SES-1|2" ? 3 : 5);


export const SISTEM: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
export const SISTEM_ORDER = ["SDS-1|2", "SES-1|2", "SES-3|4"];

/** units: limit to subjects of these units (null = all). Ranks are always among all lecturers of the subject and sistem. */
export async function lecturerAwards(session: string, term: number, staffId?: number, units: string[] | null = null): Promise<AwardRow[]> {
  return q<AwardRow>(
    `with lr as (
       select staff_id, subject, aliran_label, count(distinct matric)::int n, count(distinct class)::int classes,
              round(avg(ng), 2) ng, round(avg(score), 2) lonjakan
       from v_lecturer where session = $1 and term = $2 group by 1, 2, 3),
     banded as (
       select lr.*, (select b.code from achievement_band b where lr.lonjakan is not null and b.min_score <= lr.lonjakan order by b.min_score desc limit 1) band
       from lr),
     -- Sapphire: ranked within subject × sistem × jurusan
     lj as (
       select staff_id, subject, aliran_label, jurusan, count(distinct matric)::int n, round(avg(ng), 2) ng
       from v_lecturer where session = $1 and term = $2 group by 1, 2, 3, 4),
     ljr as (
       select lj.*, rank() over (partition by subject, aliran_label, jurusan order by ng desc)::int rank,
              case when aliran_label = 'SES-1|2' then 3 else 5 end top,
              count(*) over (partition by subject, aliran_label, jurusan)::int "of"
       from lj),
     sap as (
       select staff_id, subject, aliran_label,
              json_agg(json_build_object('jurusan', jurusan, 'n', n, 'ng', ng, 'rank', rank, 'of', "of", 'won', rank <= top)
                       order by array_position(array['SAINS HAYAT','SAINS FIZIKAL','SAINS TEKNOLOGI','SAINS KOMPUTER','PERAKAUNAN'], jurusan)) cats,
              bool_or(rank <= top) won, min(rank) best,
              (array_agg("of" order by rank, "of" desc))[1] best_of
       from ljr group by 1, 2, 3)
     select r.staff_id, st.code, st.name, st.unit, r.subject, r.aliran_label, r.n, r.classes, r.ng, bm.ng_bmkpm bmkpm,
            sp.best::int rank, sp.best_of::int "of", sp.cats sap,
            r.lonjakan, r.band,
            coalesce(r.ng > bm.ng_bmkpm, false) emas,
            coalesce(r.band in ('A', 'A*'), false) opal,
            coalesce($2::int = 2 and r.band = 'B', false) amethyst,
            coalesce(sp.won, false) sapphire
     from banded r join staff st on st.id = r.staff_id
     join sap sp on sp.staff_id = r.staff_id and sp.subject = r.subject and sp.aliran_label = r.aliran_label
     left join benchmark bm on bm.session = $1 and bm.term = $2 and bm.subject = r.subject and bm.aliran_label = r.aliran_label
     join subject sb on sb.code = r.subject
     where ($3::int is null or r.staff_id = $3) and ($4::text[] is null or sb.unit = any($4))
     order by r.subject, array_position(array['SDS-1|2','SES-1|2','SES-3|4'], r.aliran_label), sp.best, st.code`,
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
