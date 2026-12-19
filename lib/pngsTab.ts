import "server-only";
import { qc as q } from "./db";
import { PNGS_BINS } from "./students";
import { SISTEM, jur } from "./awards";
import type { PngsRow } from "./pngs";

/** PNGS below this is flagged in the aliran table and the PNGS histogram. */
export const PNGS_RISK = 3;

export type AliranPngs = {
  aliran: string; jurusan: string; label: string; n: number; p1: string | null; p2: string | null; pngk: string | null;
  pct4: string | null; risk: number; pl: string | null; pp: string | null;
};
export type PngsTabData = { rows: PngsRow[]; bins: { label: string; n: number; alert: boolean }[]; binTotal: number; byAliran: AliranPngs[] };

const FROM_ST = `from student_term st
    join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
    join aliran a on a.code = e.aliran
    join student s on s.matric = st.matric`;

/**
 * Figures for the PNGS tab (PSPM and Kecemerlangan pages): PNGS per student and aliran (no names),
 * Taburan PNGS bins and the Mengikut aliran table.
 * where(term) is the page's own condition over st / e / a / s; term is "st.term = N" (one semester) or "true" (both, for the aliran table).
 * stTerm: the semester whose PNGS is shown.
 */
export async function loadPngsTab(where: (term: string) => string, params: unknown[], stTerm: number): Promise<PngsTabData> {
  const one = where(`st.term = ${stTerm}`);
  const [dist, byAliran, raw] = await Promise.all([
    q<{ bin: number; n: number }>(
      `select width_bucket(st.pngs, array[2, 2.5, 3, 3.25, 3.5, 3.75, 4]) bin, count(*)::int n ${FROM_ST} where ${one} group by 1`, params),
    q<AliranPngs>(
      `select e.aliran, a.jurusan, a.label, (count(*) filter (where st.term = ${stTerm}))::int n,
              avg(st.pngs) filter (where st.term = 1) p1, avg(st.pngs) filter (where st.term = 2) p2,
              avg(st.pngk) filter (where st.term = ${stTerm}) pngk, 100.0 * avg((st.pngs >= 4)::int) filter (where st.term = ${stTerm}) pct4,
              (count(*) filter (where st.term = ${stTerm} and st.pngs < ${PNGS_RISK}))::int risk,
              avg(st.pngs) filter (where st.term = ${stTerm} and s.gender = 'L') pl, avg(st.pngs) filter (where st.term = ${stTerm} and s.gender = 'P') pp
       ${FROM_ST} where ${where("true")}
       group by e.aliran, a.jurusan, a.label having count(*) filter (where st.term = ${stTerm}) > 0 order by e.aliran`, params),
    q<{ pngs: string; aliran: string; label: string; jurusan: string; n: number }>(
      `select st.pngs, e.aliran, a.label, a.jurusan, count(*)::int n ${FROM_ST}
       where ${one} and st.pngs is not null group by 1, 2, 3, 4`, params),
  ]);
  const bins = PNGS_BINS.map((b, i) => ({ label: b.label, n: dist.find((d) => d.bin === i)?.n ?? 0, alert: b.hi <= PNGS_RISK }));
  return {
    rows: raw.map((r) => ({ pngs: Number(r.pngs), aliran: r.aliran, jurusan: r.jurusan, sistem: SISTEM[r.label] ?? r.label, jurName: jur(r.jurusan), n: r.n })),
    bins, binTotal: bins.reduce((a, b) => a + b.n, 0), byAliran,
  };
}
