import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, currentSession, staffScope, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";

export const dynamic = "force-dynamic";
const GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
const sign = (v: unknown) => (v === null || v === undefined ? "—" : `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(2)}`);

export default async function LecturerDetail({
  params, searchParams,
}: { params: Promise<{ code: string }>; searchParams: Promise<{ session?: string; t?: string }> }) {
  const user = await requireUser();
  const code = decodeURIComponent((await params).code).toUpperCase();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const hasT2 = (await q<{ n: number }>(`select count(*)::int n from result where session = $1 and exam = 'PSPM2'`, [session]))[0].n > 0;
  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const scope = staffScope(user, "st", 2);
  const [me] = await q<{ id: number; code: string; name: string; unit: string | null; role: Role }>(
    `select st.id, st.code, st.name, st.unit, st.role from staff st where st.code = $1 and ${scope.sql}`, [code, ...scope.params]);
  if (!me) notFound();

  // Summary per term with rank among lecturers of the same main subject
  const summary = await q<{ term: number; n: number; classes: number; ng: string; pct_etr: string; score: string; beza: string; rank: number; of: number; subject: string }>(
    `with ${LECTURER_RESULTS_CTE},
     per as (select staff_id, term, subject, count(*) n, count(distinct class) classes, avg(ng) ng,
                    100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr, avg(score) score, avg(beza) beza
             from lr group by staff_id, term, subject),
     ranked as (select *, rank() over (partition by term, subject order by beza desc nulls last) rank,
                       count(*) over (partition by term, subject) "of" from per)
     select term, subject, n::int, classes::int, ng, pct_etr, score, beza, rank::int, "of"::int
     from ranked where staff_id = $3 order by term, subject`, [session, 0, me.id]);

  const classes = await q<{
    class: string; subject: string; aliran_label: string; n: number; ng: string; pct_a: string; pct_etr: string;
    score: string; subject_mean: string; beza: string; grades: Record<string, number>;
  }>(
    `with ${LECTURER_RESULTS_CTE}
     select class, subject, aliran_label, count(*)::int n, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
            100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr,
            avg(score) score, max(subject_mean) subject_mean, avg(beza) beza,
            (select jsonb_object_agg(grade, c) from (select grade, count(*) c from lr x
               where x.staff_id = $3 and x.class = lr.class and x.subject = lr.subject group by grade) g) grades
     from lr where staff_id = $3 group by class, subject, aliran_label order by subject, class`, [session, term, me.id]);

  const belowEtr = await q<{ matric: string; student_name: string; class: string; subject: string; tov_grade: string; etr_grade: string; grade: string }>(
    `with ${LECTURER_RESULTS_CTE}
     select matric, student_name, class, subject, tov_grade, etr_grade, grade from lr
     where staff_id = $3 and etr_ng is not null and ng < etr_ng order by class, ng, student_name`, [session, term, me.id]);

  const termName = (t: number) => (t === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV");

  return (
    <div className="space-y-6">
      {user.role !== "lecturer" && <Link href={`/lecturers?session=${encodeURIComponent(session)}&t=${term}`} className="text-sm text-brand hover:underline">← Analisis pensyarah</Link>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold"><span className="font-mono">{me.code}</span> · {me.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{ROLE_LABEL[me.role]} · Unit {me.unit ?? "—"} · Sesi {session}</p>
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="session" value={session} />
          <select name="t" defaultValue={String(term)} className="input w-auto py-1.5">
            <option value="1">{termName(1)}</option>
            {hasT2 && <option value="2">{termName(2)}</option>}
          </select>
          <button className="btn-ghost">Tukar</button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {summary.map((s) => (
          <div key={`${s.term}${s.subject}`} className={`card ${s.term === term ? "ring-2 ring-brand/30" : ""}`}>
            <p className="text-xs uppercase tracking-wide text-slate-500">{termName(s.term)} · Subjek {s.subject}</p>
            <div className="mt-2 grid grid-cols-3 gap-3 text-sm">
              <div><p className="text-2xl font-semibold text-brand">{sign(s.beza)}</p><p className="text-xs text-slate-500">beza vs purata subjek</p></div>
              <div><p className="text-2xl font-semibold">{s.rank}<span className="text-base text-slate-400"> / {s.of}</span></p><p className="text-xs text-slate-500">kedudukan dalam subjek</p></div>
              <div><p className="text-2xl font-semibold">{f1(s.pct_etr)}%</p><p className="text-xs text-slate-500">capai ETR</p></div>
            </div>
            <p className="mt-2 text-xs text-slate-500">{s.classes} kelas · {s.n} calon · NG {f2(s.ng)} · skor vs TOV {sign(s.score)}</p>
          </div>
        ))}
        {!summary.length && <p className="text-sm text-slate-400">Tiada keputusan bagi kelas pensyarah ini.</p>}
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Kelas — {termName(term)}</h2>
        <table className="tbl mt-3">
          <thead><tr><th>Kelas</th><th>Subjek</th><th>Program</th><th className="text-right">Calon</th><th>Taburan gred</th>
            <th className="text-right">NG</th><th className="text-right">% A</th><th className="text-right">Capai ETR</th>
            <th className="text-right">Skor vs TOV</th><th className="text-right">Purata subjek</th><th className="text-right">Beza</th></tr></thead>
          <tbody>
            {classes.map((c) => {
              const b = Number(c.beza);
              return (
                <tr key={c.class + c.subject}>
                  <td className="font-medium">{c.class}</td><td>{c.subject}</td><td className="text-slate-500">{c.aliran_label}</td>
                  <td className="text-right">{c.n}</td>
                  <td className="text-xs text-slate-500">{GRADES.filter((g) => c.grades?.[g]).map((g) => `${g}:${c.grades[g]}`).join(" ")}</td>
                  <td className="text-right">{f2(c.ng)}</td><td className="text-right">{f1(c.pct_a)}</td>
                  <td className="text-right">{f1(c.pct_etr)}</td><td className="text-right">{sign(c.score)}</td>
                  <td className="text-right text-slate-500">{sign(c.subject_mean)}</td>
                  <td className={`text-right font-medium ${b >= 0.05 ? "text-green-700" : b <= -0.05 ? "text-red-600" : ""}`}>{sign(c.beza)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Pelajar belum capai ETR ({belowEtr.length})</h2>
        <p className="text-xs text-slate-500">Gred PSPM di bawah ETR (TOV + 1 gred) dalam kelas pensyarah ini.</p>
        <table className="tbl mt-3">
          <thead><tr><th>Nama</th><th>Kelas</th><th>Subjek</th><th className="text-center">TOV</th><th className="text-center">ETR</th><th className="text-center">Gred</th></tr></thead>
          <tbody>
            {belowEtr.map((s) => (
              <tr key={s.matric + s.subject}>
                <td><Link href={`/students/${s.matric}?session=${encodeURIComponent(session)}`} className="text-brand hover:underline">{s.student_name}</Link></td>
                <td>{s.class}</td><td>{s.subject}</td>
                <td className="text-center">{s.tov_grade}</td><td className="text-center text-slate-500">{s.etr_grade}</td>
                <td className="text-center font-medium text-accent">{s.grade}</td>
              </tr>
            ))}
            {!belowEtr.length && <tr><td colSpan={6} className="text-slate-400">Semua pelajar mencapai ETR. 🎉</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
