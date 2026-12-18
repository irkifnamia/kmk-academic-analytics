import "server-only";
import { qc as q } from "./db";
import { resultScope } from "./students";
import type { User } from "./session";

/** One step of a class's semester: the class mean NG and how many students it counts. */
export type JourneyStep = { ng: number | null; n: number };
/** Average grade journey of one class × subject × sistem taught by a lecturer, in one semester. */
export type ClassJourneyRow = {
  term: 1 | 2; class: string; subject: string; aliran_label: string;
  /** students of the class in the subject (roster) */
  n: number;
  /** mean sasaran (ETR) NG of students with a TOV */
  etr: number | null;
  tov: JourneyStep; d1: JourneyStep; d2: JourneyStep; d3: JourneyStep; pspm: JourneyStep;
};

const STEP: Record<number, "tov" | "d1" | "d2" | "d3" | "pspm"> = { 0: "tov", 1: "d1", 2: "d2", 3: "d3", 9: "pspm" };

/**
 * Perjalanan gred per kelas for a lecturer's profile, both semesters of a session.
 * Classes come from teaching (so a class shows before PSPM), students from v_roster.
 * Each step is the mean NG of the class's students who have that step: TOV (v_roster.tov_ng),
 * Diagnostik 1–3 (v_diag.ng, the diagnostik grade on the NG scale) and PSPM (v_result.ng).
 * Only results the viewer may see count (resultScope), as in the rest of the lecturer profile.
 */
export async function lecturerClassJourneys(user: User, session: string, staffId: number): Promise<ClassJourneyRow[]> {
  const rs = resultScope(user, 3, { session: "r.session", matric: "r.matric", subject: "r.subject" });
  const rows = await q<{ term: number; class: string; subject: string; aliran_label: string; test: number; n: number; k: number; ng: string | null; etr: string | null }>(
    `with tc as (select distinct term, class, subject from teaching where session = $1 and staff_id = $2),
     ros as (select r.term, r.class, r.subject, r.aliran_label, r.matric, r.tov_ng, r.etr_ng
             from v_roster r join tc on tc.term = r.term and tc.class = r.class and tc.subject = r.subject
             where r.session = $1 and ${rs.sql}),
     ex as (select d.term, d.matric, d.subject, d.test, d.ng from v_diag d where d.session = $1
            union all
            select v.term, v.matric, v.subject, 9, v.ng from v_result v where v.session = $1 and v.ng is not null)
     select term, class, subject, aliran_label, 0 test, count(*)::int n, count(tov_ng)::int k, avg(tov_ng) ng, avg(etr_ng) etr
       from ros group by 1, 2, 3, 4
     union all
     select ros.term, ros.class, ros.subject, ros.aliran_label, ex.test, count(*)::int, count(ex.ng)::int, avg(ex.ng), null
       from ros join ex on ex.term = ros.term and ex.matric = ros.matric and ex.subject = ros.subject
      group by 1, 2, 3, 4, 5`, [session, staffId, ...rs.params]);
  const num = (v: string | null) => (v === null ? null : Number(v));
  const out = new Map<string, ClassJourneyRow>();
  const empty = (): JourneyStep => ({ ng: null, n: 0 });
  for (const r of rows.filter((x) => x.test === 0)) {
    out.set(`${r.term}|${r.class}|${r.subject}|${r.aliran_label}`, {
      term: r.term as 1 | 2, class: r.class, subject: r.subject, aliran_label: r.aliran_label, n: r.n, etr: num(r.etr),
      tov: { ng: num(r.ng), n: r.k }, d1: empty(), d2: empty(), d3: empty(), pspm: empty(),
    });
  }
  for (const r of rows.filter((x) => x.test !== 0)) {
    const g = out.get(`${r.term}|${r.class}|${r.subject}|${r.aliran_label}`);
    if (g && STEP[r.test]) g[STEP[r.test]] = { ng: num(r.ng), n: r.k };
  }
  return [...out.values()].sort((a, b) => a.term - b.term || a.subject.localeCompare(b.subject) || a.class.localeCompare(b.class) || a.aliran_label.localeCompare(b.aliran_label));
}
