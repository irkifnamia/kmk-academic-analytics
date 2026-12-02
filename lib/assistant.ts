import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { q } from "./db";
import type { User } from "./session";
import { LECTURER_RESULTS_CTE } from "./lecturers";
import { analyse } from "./itemstats";

/**
 * Read-only tools for the assistant. Each runs a fixed, parameterised query (no free SQL),
 * so the assistant can only see what the analytics pages show.
 */
export function assistantTools(user: User, session: string) {
  const term = z.number().int().min(1).max(2).describe("1 = PSPM Sem I/III, 2 = PSPM Sem II/IV");
  const prog = z.enum(["SDS-1|2", "SES-1|2", "SES-3|4"]).optional().describe("Programme filter; omit for all");
  const r2 = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100);
  const clean = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^-?\d+\.\d{3,}$/.test(v) ? r2(v) : v])));

  return {
    overview: tool({
      description: "College-wide summary for a term: students, mean PNGS/PNGK, % PNGS 4.00, mean subject NG, % reaching ETR, mean score vs TOV.",
      inputSchema: z.object({ term }),
      execute: async ({ term: t }) => clean(await q(
        `select (select count(*) from student_term where session = $1 and term = $2) students,
                (select avg(pngs) from student_term where session = $1 and term = $2) mean_pngs,
                (select avg(pngk) from student_term where session = $1 and term = $2) mean_pngk,
                (select 100.0 * avg((pngs >= 4)::int) from student_term where session = $1 and term = $2) pct_pngs_4,
                avg(ng) mean_ng, 100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_reach_etr, avg(score) mean_score_vs_tov
         from v_result where session = $1 and term = $2`, [session, t])),
    }),

    subject_stats: tool({
      description: "Per subject and programme: candidates, mean NG, BMKPM national NG, % grade A, % reaching ETR, mean score vs TOV.",
      inputSchema: z.object({ term, programme: prog }),
      execute: async ({ term: t, programme }) => clean(await q(
        `select v.aliran_label programme, v.subject, v.unit, count(*) candidates, avg(v.ng) mean_ng, max(b.ng_bmkpm) bmkpm_ng,
                100.0 * avg((v.grade = 'A')::int) pct_a, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_reach_etr,
                avg(v.score) mean_score_vs_tov
         from v_result v left join benchmark b on b.session = v.session and b.term = v.term and b.aliran_label = v.aliran_label and b.subject = v.subject
         where v.session = $1 and v.term = $2 and ($3::text is null or v.aliran_label = $3)
         group by v.aliran_label, v.subject, v.unit order by 1, 2`, [session, t, programme ?? null])),
    }),

    class_stats: tool({
      description: "Per class for one subject: candidates, mean NG, % A, % reaching ETR, mean score vs TOV, lecturer codes.",
      inputSchema: z.object({ term, subject: z.string().length(2).describe("2-letter subject code, e.g. SM, SB, DK") }),
      execute: async ({ term: t, subject }) => clean(await q(
        `select v.class, v.aliran_label programme, count(*) candidates, avg(v.ng) mean_ng, 100.0 * avg((v.grade = 'A')::int) pct_a,
                100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_reach_etr, avg(v.score) mean_score_vs_tov,
                (select string_agg(st.code || ' ' || st.name, ', ') from teaching tc join staff st on st.id = tc.staff_id
                  where tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject) lecturers
         from v_result v where v.session = $1 and v.term = $2 and v.subject = upper($3)
         group by v.session, v.term, v.class, v.aliran_label, v.subject order by avg(v.score) desc`, [session, t, subject])),
    }),

    lecturer_ranking: tool({
      description: "Lecturers ranked by 'beza' (value added: students' score vs TOV minus the mean for the same subject and programme). Optional subject or unit filter.",
      inputSchema: z.object({
        term, subject: z.string().length(2).optional(),
        unit: z.string().optional().describe("Unit name, e.g. MATEMATIK, KIMIA"), limit: z.number().int().min(1).max(60).optional(),
      }),
      execute: async ({ term: t, subject, unit, limit }) => clean(await q(
        `with ${LECTURER_RESULTS_CTE}
         select st.code, st.name, st.unit, string_agg(distinct lr.subject, ',') subjects, count(distinct lr.class) classes, count(*) candidates,
                avg(lr.ng) mean_ng, 100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) pct_reach_etr,
                avg(lr.score) mean_score_vs_tov, avg(lr.beza) beza
         from lr join staff st on st.id = lr.staff_id
         where ($3::text is null or lr.subject = upper($3)) and ($4::text is null or st.unit = upper($4))
         group by st.id order by avg(lr.beza) desc limit $5`, [session, t, subject ?? null, unit ?? null, limit ?? 30])),
    }),

    students_needing_attention: tool({
      description: "Students with PNGS below a threshold, or whose PNGS fell by 0.30 or more from Sem I to Sem II. Returns up to 50.",
      inputSchema: z.object({
        term, threshold: z.number().min(0).max(4).optional().describe("PNGS threshold, default 3.00"),
        aliran: z.string().optional().describe("Aliran code e.g. M001"), class: z.string().optional(),
      }),
      execute: async ({ term: t, threshold, aliran, class: cls }) => clean(await q(
        `select s.name, s.matric, e.class, e.aliran, st.pngs,
                (select pngs from student_term x where x.session = st.session and x.term = 1 and x.matric = st.matric) pngs_sem1,
                (select string_agg(v.subject || ' ' || v.grade, ', ') from v_result v where v.session = st.session and v.term = st.term and v.matric = st.matric and v.ng < 3) weak_subjects
         from student_term st join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
         join student s on s.matric = st.matric
         where st.session = $1 and st.term = $2 and ($4::text is null or e.aliran = upper($4)) and ($5::text is null or e.class = upper($5))
           and (st.pngs < $3 or st.pngs - (select pngs from student_term x where x.session = st.session and x.term = 1 and x.matric = st.matric) <= -0.3)
         order by st.pngs limit 50`, [session, t, threshold ?? 3, aliran ?? null, cls ?? null])),
    }),

    aliran_stats: tool({
      description: "Per aliran: students, mean PNGS for Sem I/III and II/IV, mean PNGK, % PNGS 4.00, mean PNGS by gender.",
      inputSchema: z.object({}),
      execute: async () => clean(await q(
        `select e.aliran, a.jurusan, a.label programme, count(distinct st.matric) students,
                avg(st.pngs) filter (where st.term = 1) pngs_sem1, avg(st.pngs) filter (where st.term = 2) pngs_sem2,
                avg(st.pngk) filter (where st.term = 2) pngk, 100.0 * avg((st.pngs >= 4)::int) filter (where st.term = 2) pct_4_sem2,
                avg(st.pngs) filter (where st.term = 2 and s.gender = 'L') pngs_l, avg(st.pngs) filter (where st.term = 2 and s.gender = 'P') pngs_p
         from student_term st join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
         join aliran a on a.code = e.aliran join student s on s.matric = st.matric
         where st.session = $1 group by e.aliran, a.jurusan, a.label order by 1`, [session])),
    }),

    item_analysis: tool({
      description: "Item analysis of internal tests: reliability (Cronbach alpha) and flagged questions (difficulty p, discrimination D, item-total r).",
      inputSchema: z.object({ test_name: z.string().optional().describe("Part of the test name; omit to list all tests") }),
      execute: async ({ test_name }) => {
        const tests = await q<{ id: number; name: string; subject: string }>(
          `select id, name, subject from assessment where session = $1 and ($2::text is null or name ilike '%' || $2 || '%') order by name`,
          [session, test_name ?? null]);
        const out = [];
        for (const t of tests.slice(0, 5)) {
          const items = await q<{ no: number; max: string; topic: string | null }>(`select item_no no, max_mark max, topic from assessment_item where assessment_id = $1`, [t.id]);
          const rows = await q<{ matric: string; no: number; mark: string }>(`select matric, item_no no, mark from item_score where assessment_id = $1`, [t.id]);
          const m = new Map<string, Map<number, number>>();
          for (const r of rows) { if (!m.has(r.matric)) m.set(r.matric, new Map()); m.get(r.matric)!.set(r.no, Number(r.mark)); }
          const st = analyse(items.map((i) => ({ no: i.no, max: Number(i.max), topic: i.topic })), m);
          out.push({
            test: t.name, subject: t.subject, candidates: st.n, mean_pct: r2(st.meanPct), alpha: r2(st.alpha),
            flagged: st.items.filter((i) => i.flags.length).map((i) => ({ q: `S${i.no}`, topic: i.topic, p: r2(i.p), D: r2(i.D), r: r2(i.rit), flags: i.flags })),
          });
        }
        return out;
      },
    }),
  };
}

export const ASSISTANT_SYSTEM = (session: string) => `You are the KMK Academic Analytics assistant for Kolej Matrikulasi Kedah (a Malaysian pre-university college), session ${session}.
Answer in the language the user writes in (usually Bahasa Melayu or English). Be concise and lead with the answer.
Only state numbers that come from your tools; call tools as needed and never guess figures. Round to 2 decimals.
Key terms: NG = nilai gred (A = 4.00). PNGS = semester GPA, PNGK = cumulative GPA. TOV = SPM-based starting grade per subject;
ETR = one grade above TOV; "score vs TOV" = NG minus TOV NG (value added); "beza" = a lecturer's value added relative to the mean for the same subject and programme.
Programmes: SDS-1|2 (two-semester), SES-1|2 and SES-3|4 (four-semester; SES Sem III/IV students share H/F/K classes with SDS).
When ranking lecturers, prefer beza over raw NG, and note small class sizes. If a question cannot be answered from the tools, say so.`;
