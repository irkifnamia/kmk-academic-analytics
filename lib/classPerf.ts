import "server-only";
import { q } from "./db";
import type { User } from "./session";

/** Classes are grouped by the mix of sistem among their students (many SDS classes also hold SES 3|4 students). */
export const CLASS_GROUP_ORDER = ["SDS-1|2", "SES-3|4", "SDS-1|2+SES-3|4", "SES-1|2"];
const GROUP_PART: Record<string, string> = { "SDS-1|2": "SDS 1|2", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
/** "SDS-1|2+SES-3|4" → "SDS 1|2 & SES 3|4" */
export const groupName = (g: string) => g.split("+").map((x) => GROUP_PART[x] ?? x).join(" & ");
/** Group key from a list of sistem labels (any order, duplicates allowed). */
export const groupOf = (labels: (string | null | undefined)[]) => [...new Set(labels.filter(Boolean) as string[])].sort().join("+");
/** Groups present in the stats, in the agreed order, then any unexpected mixes. */
export const groupsIn = (labels: string[]) => {
  const have = new Set(labels);
  return [...CLASS_GROUP_ORDER.filter((g) => have.has(g)), ...[...have].filter((g) => !CLASS_GROUP_ORDER.includes(g)).sort()];
};

/**
 * Prestasi kelas (Kelas page): each class's performance across every subject its students take, for one semester.
 * Classes are ranked only against classes of the same sistem (SDS-1|2, SES-1|2, SES-3|4), since they sit different papers.
 * Figures come from the semester's results (v_result), PNGS (student_term), Diagnostik (v_diag) and TOV (v_roster).
 */
export type ClassStat = {
  class: string; label: string; n: number;
  pngs: number | null; p35: number | null; p40: number | null; npngs: number;
  lulus: number | null; capai: number | null; ng: number | null; lj: number | null; alla: number | null; nres: number;
  tov: number | null; d1: number | null; d2: number | null; d3: number | null;
  rank?: number | null; of?: number;
};

export const METRICS = {
  pngs: { label: "Min PNGS", fmt: "ng", need: "pspm" },
  p35: { label: "% PNGS ≥ 3.50", fmt: "pct", need: "pspm" },
  p40: { label: "% PNGS 4.00", fmt: "pct", need: "pspm" },
  lulus: { label: "% lulus semua", fmt: "pct", need: "pspm" },
  capai: { label: "% capai sasaran", fmt: "pct", need: "pspm" },
  ng: { label: "Min NG", fmt: "ng", need: "pspm" },
  lj: { label: "Lonjakan", fmt: "delta", need: "pspm" },
  alla: { label: "% semua A", fmt: "pct", need: "pspm" },
  d1: { label: "Min markah D1", fmt: "mark", need: "diag" },
  d2: { label: "Min markah D2", fmt: "mark", need: "diag" },
  d3: { label: "Min markah D3", fmt: "mark", need: "diag" },
  tov: { label: "Min NG TOV", fmt: "ng", need: "tov" },
} as const;
export type Metric = keyof typeof METRICS;

export function fmtMetric(m: Metric, v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  switch (METRICS[m].fmt) {
    case "pct": return `${Math.round(v * 100)}%`;
    case "delta": { const r = Math.round(v * 100); return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${(Math.abs(r) / 100).toFixed(2)}`; }
    case "mark": return v.toFixed(1);
    default: return v.toFixed(2);
  }
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const PASS = `('A','A-','B+','B','B-','C+','C')`;

export async function classStats(session: string, term: number): Promise<ClassStat[]> {
  const rows = await q<Record<string, unknown>>(
    `with en as (select e.matric, e.class, a.label from enrolment e join aliran a on a.code = e.aliran where e.session = $1 and e.term = $2),
          r as (select v.matric, v.class, v.grade, v.ng, v.tov_ng, v.etr_ng from v_result v
                join subject s on s.code = v.subject and s.counted where v.session = $1 and v.term = $2),
          k as (select class, string_agg(distinct label, '+' order by label) label, count(distinct matric)::int n from en group by 1),
          pc as (select class, avg(ng) ng, avg(ng - tov_ng) filter (where tov_ng is not null) lj,
                        count(*) filter (where etr_ng is not null and ng >= etr_ng)::float / nullif(count(*) filter (where etr_ng is not null), 0) capai
                 from r group by 1),
          ps as (select class, matric, bool_and(grade in ${PASS}) lulus, bool_and(grade = 'A') alla from r group by 1, 2),
          pp as (select class, avg(lulus::int) lulus, avg(alla::int) alla, count(*)::int nres from ps group by 1),
          pg as (select en.class, avg(st.pngs) pngs, avg((st.pngs >= 3.5)::int) p35, avg((st.pngs >= 4)::int) p40, count(st.pngs)::int npngs
                 from en join student_term st on st.session = $1 and st.term = $2 and st.matric = en.matric where st.pngs is not null group by 1),
          dg as (select class, avg(mark) filter (where test = 1) d1, avg(mark) filter (where test = 2) d2, avg(mark) filter (where test = 3) d3
                 from v_diag where session = $1 and term = $2 group by 1),
          tv as (select class, avg(tov_ng) tov from v_roster where session = $1 and term = $2 group by 1)
     select k.class, k.label, k.n, pg.pngs, pg.p35, pg.p40, coalesce(pg.npngs, 0) npngs, pp.lulus, pc.capai, pc.ng, pc.lj, pp.alla,
            coalesce(pp.nres, 0) nres, tv.tov, dg.d1, dg.d2, dg.d3
     from k left join pc using (class) left join pp using (class) left join pg using (class) left join dg using (class) left join tv using (class)
     order by k.class`, [session, term]);
  return rows.map((r) => ({
    class: String(r.class), label: String(r.label), n: Number(r.n), npngs: Number(r.npngs), nres: Number(r.nres),
    pngs: num(r.pngs), p35: num(r.p35), p40: num(r.p40), lulus: num(r.lulus), capai: num(r.capai), ng: num(r.ng), lj: num(r.lj),
    alla: num(r.alla), tov: num(r.tov), d1: num(r.d1), d2: num(r.d2), d3: num(r.d3),
  }));
}

/** Competition rank (ties share a place) within each sistem, highest first; classes without the figure are unranked. */
export function rankBy(stats: ClassStat[], m: Metric): ClassStat[] {
  const groups = new Map<string, ClassStat[]>();
  for (const s of stats) groups.set(s.label, [...(groups.get(s.label) ?? []), s]);
  const out: ClassStat[] = [];
  for (const g of groups.values()) {
    const has = g.filter((s) => s[m] !== null).sort((a, b) => (b[m] as number) - (a[m] as number));
    has.forEach((s, i) => {
      const prev = has[i - 1];
      const r = prev && Math.round((prev[m] as number) * 1e4) === Math.round((s[m] as number) * 1e4) ? prev.rank! : i + 1;
      out.push({ ...s, rank: r, of: has.length });
    });
    for (const s of g.filter((x) => x[m] === null)) out.push({ ...s, rank: null, of: has.length });
  }
  return out;
}

/** The best figure to rank by for a semester: PNGS once results are in, else the latest Diagnostik, else TOV. */
export function defaultMetric(stats: ClassStat[]): Metric {
  if (stats.some((s) => s.pngs !== null)) return "pngs";
  if (stats.some((s) => s.d3 !== null)) return "d3";
  if (stats.some((s) => s.d2 !== null)) return "d2";
  if (stats.some((s) => s.d1 !== null)) return "d1";
  return "tov";
}

/** KMK-wide average of a figure for one sistem (classes weighted by students with that figure). */
export function sistemAverage(stats: ClassStat[], label: string, m: Metric): number | null {
  const g = stats.filter((s) => s.label === label && s[m] !== null);
  if (!g.length) return null;
  const w = (s: ClassStat) => (m.startsWith("p") || m === "pngs" ? s.npngs : s.nres) || s.n;
  const tw = g.reduce((a, s) => a + w(s), 0);
  return tw ? g.reduce((a, s) => a + (s[m] as number) * w(s), 0) / tw : null;
}

/** Who sees a class's subject profile: management, KJ, KU and admin always; a lecturer only for a class they teach. */
export async function seesSubjectProfile(user: User, session: string, cls: string): Promise<boolean> {
  if (["admin", "management", "ketua_jabatan", "ketua_unit"].includes(user.role)) return true;
  if (user.role !== "lecturer") return false;
  const r = await q<{ x: number }>(`select 1 x from teaching where session = $1 and class = $2 and staff_id = $3 limit 1`, [session, cls, user.id]);
  return r.length > 0;
}

export type SubjectProfile = { subject: string; staff: string | null; ng: number | null; kmk: number | null; capai: number | null; lj: number | null; n: number };

/** One class's results per subject against the KMK average for the same subject, sistem and semester. */
export async function subjectProfile(session: string, term: number, cls: string): Promise<SubjectProfile[]> {
  const rows = await q<Record<string, unknown>>(
    `with c as (select v.subject, v.aliran_label, v.ng, v.tov_ng, v.etr_ng from v_result v join subject s on s.code = v.subject and s.counted
                where v.session = $1 and v.term = $2 and v.class = $3),
          labs as (select distinct aliran_label from c),
          kmk as (select v.subject, avg(v.ng) ng from v_result v where v.session = $1 and v.term = $2 and v.aliran_label in (select aliran_label from labs) group by 1)
     select c.subject, avg(c.ng) ng, max(kmk.ng) kmk, count(*)::int n,
            count(*) filter (where c.etr_ng is not null and c.ng >= c.etr_ng)::float / nullif(count(*) filter (where c.etr_ng is not null), 0) capai,
            avg(c.ng - c.tov_ng) filter (where c.tov_ng is not null) lj,
            (select string_agg(distinct st.code, ', ') from teaching t join staff st on st.id = t.staff_id
             where t.session = $1 and t.term = $2 and t.class = $3 and t.subject = c.subject) staff
     from c left join kmk on kmk.subject = c.subject group by c.subject order by c.subject`, [session, term, cls]);
  return rows.map((r) => ({ subject: String(r.subject), staff: (r.staff as string) ?? null, ng: num(r.ng), kmk: num(r.kmk), capai: num(r.capai), lj: num(r.lj), n: Number(r.n) }));
}

/** The class's average NG at each step of the semester: TOV, D1–D3 (diagnostik grade → NG), PSPM. */
export async function classJourney(session: string, term: number, cls: string) {
  const [r] = await q<Record<string, unknown>>(
    `select (select avg(tov_ng) from v_roster where session = $1 and term = $2 and class = $3) tov,
            (select avg(ng) from v_diag where session = $1 and term = $2 and class = $3 and test = 1) d1,
            (select avg(ng) from v_diag where session = $1 and term = $2 and class = $3 and test = 2) d2,
            (select avg(ng) from v_diag where session = $1 and term = $2 and class = $3 and test = 3) d3,
            (select avg(v.ng) from v_result v join subject s on s.code = v.subject and s.counted where v.session = $1 and v.term = $2 and v.class = $3) pspm,
            (select avg(etr_ng) from v_roster where session = $1 and term = $2 and class = $3) etr`, [session, term, cls]);
  return { tov: num(r.tov), d1: num(r.d1), d2: num(r.d2), d3: num(r.d3), pspm: num(r.pspm), etr: num(r.etr) };
}

/** Students of the class below their sasaran in two or more subjects this semester. */
export async function studentsToWatch(session: string, term: number, cls: string) {
  return q<{ matric: string; name: string; n: number; subjects: string }>(
    `select v.matric, max(v.student_name) name, count(*)::int n, string_agg(v.subject || ' ' || v.grade, ', ' order by v.subject) subjects
     from v_result v join subject s on s.code = v.subject and s.counted
     where v.session = $1 and v.term = $2 and v.class = $3 and v.etr_ng is not null and v.ng < v.etr_ng
     group by v.matric having count(*) >= 2 order by count(*) desc, max(v.student_name)`, [session, term, cls]);
}
