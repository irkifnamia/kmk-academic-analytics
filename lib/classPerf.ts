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
  /** true for the row covering all the class's students (its own sistem, or the combined table for a mixed class) */
  whole: boolean;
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

/**
 * Optional filters for classStats. jurs: only students of these jurusan (classes are counted with those students).
 * subs: only these subjects' results, Diagnostik and TOV; PNGS covers every subject, so the PNGS figures are left out,
 * and only classes that take one of the subjects are kept.
 */
export type ClassFilter = { subs?: string[]; jurs?: string[] };

export async function classStats(session: string, term: number, f: ClassFilter = {}): Promise<ClassStat[]> {
  const subs = f.subs?.length ? f.subs : null, jurs = f.jurs?.length ? f.jurs : null;
  const rows = await q<Record<string, unknown>>(
    `with en as (select e.matric, e.class, a.label from enrolment e join aliran a on a.code = e.aliran
                 where e.session = $1 and e.term = $2 and ($3::text[] is null or a.jurusan = any($3::text[]))),
          mix as (select class, string_agg(distinct label, '+' order by label) mk, count(distinct label) nl from en group by 1),
          -- every class sits in one table per sistem of its students (only those students),
          -- and a mixed class also in the combined table (all its students)
          g as (select class, matric, label grp from en
                union all select en.class, en.matric, mix.mk from en join mix using (class) where mix.nl > 1),
          r as (select g.grp, v.matric, v.class, v.grade, v.ng, v.tov_ng, v.etr_ng from v_result v
                join subject s on s.code = v.subject and s.counted
                join g on g.class = v.class and g.matric = v.matric where v.session = $1 and v.term = $2 and ($4::text[] is null or v.subject = any($4::text[]))),
          k as (select g.class, g.grp, count(distinct g.matric)::int n, bool_or(g.grp = mix.mk) whole from g join mix using (class) group by 1, 2),
          pc as (select class, grp, avg(ng) ng, avg(ng - tov_ng) filter (where tov_ng is not null) lj,
                        count(*) filter (where etr_ng is not null and ng >= etr_ng)::float / nullif(count(*) filter (where etr_ng is not null), 0) capai
                 from r group by 1, 2),
          ps as (select class, grp, matric, bool_and(grade in ${PASS}) lulus, bool_and(grade = 'A') alla from r group by 1, 2, 3),
          pp as (select class, grp, avg(lulus::int) lulus, avg(alla::int) alla, count(*)::int nres from ps group by 1, 2),
          pg as (select g.class, g.grp, avg(st.pngs) pngs, avg((st.pngs >= 3.5)::int) p35, avg((st.pngs >= 4)::int) p40, count(st.pngs)::int npngs
                 from g join student_term st on st.session = $1 and st.term = $2 and st.matric = g.matric where st.pngs is not null and $4::text[] is null group by 1, 2),
          dg as (select g.class, g.grp, avg(d.mark) filter (where d.test = 1) d1, avg(d.mark) filter (where d.test = 2) d2, avg(d.mark) filter (where d.test = 3) d3
                 from v_diag d join g on g.class = d.class and g.matric = d.matric where d.session = $1 and d.term = $2 and ($4::text[] is null or d.subject = any($4::text[])) group by 1, 2),
          tv as (select g.class, g.grp, avg(t.tov_ng) tov from v_roster t join g on g.class = t.class and g.matric = t.matric
                 where t.session = $1 and t.term = $2 and ($4::text[] is null or t.subject = any($4::text[])) group by 1, 2)
     select k.class, k.grp label, k.n, k.whole, pg.pngs, pg.p35, pg.p40, coalesce(pg.npngs, 0) npngs, pp.lulus, pc.capai, pc.ng, pc.lj, pp.alla,
            coalesce(pp.nres, 0) nres, tv.tov, dg.d1, dg.d2, dg.d3
     from k left join pc using (class, grp) left join pp using (class, grp) left join pg using (class, grp)
            left join dg using (class, grp) left join tv using (class, grp)
     where $4::text[] is null or k.class in (select class from teaching where session = $1 and term = $2 and subject = any($4::text[])
                                              union select class from r union select class from dg union select class from tv)
     order by k.class, k.grp`, [session, term, jurs, subs]);
  return rows.map((r) => ({
    class: String(r.class), label: String(r.label), whole: Boolean(r.whole), n: Number(r.n), npngs: Number(r.npngs), nres: Number(r.nres),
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
    let last = 0;
    has.forEach((s, i) => {
      const prev = has[i - 1];
      // equal values (to 4 d.p.) share the place of the first of them
      last = prev && Math.round((prev[m] as number) * 1e4) === Math.round((s[m] as number) * 1e4) ? last : i + 1;
      out.push({ ...s, rank: last, of: has.length });
    });
    for (const s of g.filter((x) => x[m] === null)) out.push({ ...s, rank: null, of: has.length });
  }
  return out;
}

/** The best figure to rank by for a semester: PNGS once results are in (Min NG when PNGS is left out, e.g. one subject), else the latest Diagnostik, else TOV. */
export function defaultMetric(stats: ClassStat[]): Metric {
  if (stats.some((s) => s.pngs !== null)) return "pngs";
  if (stats.some((s) => s.ng !== null)) return "ng";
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

/**
 * Subjects this user may pick in Prestasi kelas: a class's figures for one subject show how its lecturer did, so this
 * follows the subject profile and the Unit page. Admin, management, KJ and KU: every counted subject taught that session.
 * Lecturer: their unit's subjects (as on the Unit page) and subjects they teach. Akses Pelajar: none (no lecturer data).
 */
export async function prestasiSubjects(user: User, session: string): Promise<string[]> {
  if (user.role === "akses_pelajar") return [];
  const all = ["admin", "management", "ketua_jabatan", "ketua_unit"].includes(user.role);
  return (await q<{ code: string }>(
    `select s.code from subject s where s.counted and exists (select 1 from teaching t where t.session = $1 and t.subject = s.code)
       and ($2::boolean or s.unit = $3 or exists (select 1 from teaching t where t.session = $1 and t.subject = s.code and t.staff_id = $4))
     order by s.code`, [session, all, user.unit, user.id])).map((r) => r.code);
}

/** Jurusan with students enrolled in the session, in the usual order. */
export async function sessionJurusan(session: string): Promise<string[]> {
  return (await q<{ j: string }>(`select distinct a.jurusan j from enrolment e join aliran a on a.code = e.aliran where e.session = $1`, [session])).map((r) => r.j);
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
