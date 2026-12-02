import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
const delta = (a: unknown, b: unknown, d = 2) => {
  if (a === null || a === undefined || b === null || b === undefined) return { t: "—", c: "" };
  const x = Number(b) - Number(a);
  return { t: `${x >= 0 ? "+" : ""}${x.toFixed(d)}`, c: x > 0.005 ? "text-green-700" : x < -0.005 ? "text-red-600" : "text-slate-500" };
};
const BANDS = ["< 3.00", "3.00–3.49", "3.50–3.74", "3.75–3.99", "4.00"];
const bandSql = (col: string) => `case when ${col} < 3 then 0 when ${col} < 3.5 then 1 when ${col} < 3.75 then 2 when ${col} < 4 then 3 else 4 end`;

/** Tiny inline line chart (SVG), values 0..4 scaled to a given range. */
function Spark({ values, lo, hi }: { values: (number | null)[]; lo: number; hi: number }) {
  const pts = values.map((v, i) => (v === null ? null : [10 + (i * 180) / Math.max(1, values.length - 1), 40 - ((v - lo) / (hi - lo)) * 32]));
  const path = pts.filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p![0].toFixed(1)},${p![1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 200 48" className="h-12 w-48">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" className="text-brand" />
      {pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="3" className="fill-brand" />)}
    </svg>
  );
}

export default async function TrendsPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const sessions = (await q<{ code: string }>(`select code from academic_session order by code`)).map((r) => r.code);

  // Overall series: every (session, term) point
  const series = await q<{ session: string; term: number; pngs: string; pct4: string; ng: string | null; pct_etr: string | null; n: number }>(
    `select st.session, st.term, avg(st.pngs) pngs, 100.0 * avg((st.pngs >= 4)::int) pct4, count(*)::int n,
            (select avg(ng) from v_result v where v.session = st.session and v.term = st.term) ng,
            (select 100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) from v_result v where v.session = st.session and v.term = st.term) pct_etr
     from student_term st group by st.session, st.term order by st.session, st.term`);

  // Subject change Sem I -> Sem II within the chosen session
  const subj = await q<{ subject: string; aliran_label: string; ng1: string | null; ng2: string | null; etr1: string | null; etr2: string | null; a1: string | null; a2: string | null }>(
    `select subject, aliran_label,
            avg(ng) filter (where term = 1) ng1, avg(ng) filter (where term = 2) ng2,
            100.0 * avg((ng >= etr_ng)::int) filter (where term = 1 and etr_ng is not null) etr1,
            100.0 * avg((ng >= etr_ng)::int) filter (where term = 2 and etr_ng is not null) etr2,
            100.0 * avg((grade = 'A')::int) filter (where term = 1) a1, 100.0 * avg((grade = 'A')::int) filter (where term = 2) a2
     from v_result where session = $1 group by subject, aliran_label order by aliran_label, subject`, [session]);

  // Subject NG across sessions (Sem II / IV, else Sem I)
  const across = await q<{ subject: string; aliran_label: string; session: string; ng: string }>(
    `select subject, aliran_label, session, avg(ng) ng from v_result
     where term = 2 or not exists (select 1 from result r where r.session = v_result.session and r.exam = 'PSPM2')
     group by subject, aliran_label, session`);
  const acrossKeys = [...new Set(across.map((a) => `${a.aliran_label}|${a.subject}`))].sort();

  // PNGS band movement Sem I -> Sem II
  const move = await q<{ b1: number; b2: number; n: number }>(
    `select ${bandSql("a.pngs")} b1, ${bandSql("b.pngs")} b2, count(*)::int n
     from student_term a join student_term b on b.session = a.session and b.matric = a.matric and b.term = 2
     where a.session = $1 and a.term = 1 group by 1, 2`, [session]);
  const mv = (i: number, j: number) => move.find((m) => m.b1 === i && m.b2 === j)?.n ?? 0;
  const up = move.filter((m) => m.b2 > m.b1).reduce((a, m) => a + m.n, 0);
  const down = move.filter((m) => m.b2 < m.b1).reduce((a, m) => a + m.n, 0);
  const same = move.filter((m) => m.b2 === m.b1).reduce((a, m) => a + m.n, 0);

  const label = (s: { session: string; term: number }) => `${s.session} ${s.term === 1 ? "I/III" : "II/IV"}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Trend</h1>
          <p className="mt-1 text-sm text-slate-500">
            Perubahan dari Sem I ke Sem II, dan dari sesi ke sesi. {sessions.length < 2 && "Perbandingan antara sesi akan muncul apabila data sesi seterusnya dimuat naik."}
          </p>
        </div>
        {sessions.length > 1 && (
          <form className="flex gap-2">
            <select name="session" defaultValue={session} className="input w-auto py-1.5">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn-ghost">Pilih</button>
          </form>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {[
          ["Purata PNGS", series.map((s) => Number(s.pngs)), 3.4, 4, (s: (typeof series)[number]) => f2(s.pngs)],
          ["% PNGS 4.00", series.map((s) => Number(s.pct4)), 0, 100, (s: (typeof series)[number]) => `${f1(s.pct4)}%`],
          ["Purata NG subjek", series.map((s) => (s.ng === null ? null : Number(s.ng))), 3.4, 4, (s: (typeof series)[number]) => f2(s.ng)],
          ["% capai ETR", series.map((s) => (s.pct_etr === null ? null : Number(s.pct_etr))), 50, 100, (s: (typeof series)[number]) => `${f1(s.pct_etr)}%`],
        ].map(([title, vals, lo, hi, fmt]) => (
          <div key={title as string} className="card">
            <p className="text-xs uppercase tracking-wide text-slate-500">{title as string}</p>
            <Spark values={vals as (number | null)[]} lo={lo as number} hi={hi as number} />
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
              {series.map((s) => <span key={label(s)}>{label(s)}: <b className="text-slate-700">{(fmt as (s: (typeof series)[number]) => string)(s)}</b></span>)}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Subjek: Sem I/III → Sem II/IV ({session})</h2>
          <table className="tbl mt-3">
            <thead><tr><th>Program</th><th>Subjek</th><th className="text-right">NG I</th><th className="text-right">NG II</th><th className="text-right">Δ</th>
              <th className="text-right">% ETR I</th><th className="text-right">% ETR II</th><th className="text-right">Δ</th><th className="text-right">% A I → II</th></tr></thead>
            <tbody>
              {subj.map((s) => {
                const d1 = delta(s.ng1, s.ng2), d2 = delta(s.etr1, s.etr2, 1);
                return (
                  <tr key={s.aliran_label + s.subject}>
                    <td className="text-slate-500">{s.aliran_label}</td><td className="font-medium">{s.subject}</td>
                    <td className="text-right">{f2(s.ng1)}</td><td className="text-right">{f2(s.ng2)}</td><td className={`text-right font-medium ${d1.c}`}>{d1.t}</td>
                    <td className="text-right">{f1(s.etr1)}</td><td className="text-right">{f1(s.etr2)}</td><td className={`text-right ${d2.c}`}>{d2.t}</td>
                    <td className="text-right text-xs text-slate-500">{f1(s.a1)} → {f1(s.a2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Pergerakan PNGS pelajar</h2>
          <p className="text-xs text-slate-500">Baris = band PNGS Sem I/III, lajur = Sem II/IV. Naik {up} · Kekal {same} · Turun {down}.</p>
          <table className="tbl mt-3 text-center">
            <thead><tr><th>I \ II</th>{BANDS.map((b) => <th key={b} className="text-center text-[10px]">{b}</th>)}</tr></thead>
            <tbody>
              {BANDS.map((b, i) => (
                <tr key={b}>
                  <td className="text-left text-xs font-medium">{b}</td>
                  {BANDS.map((_, j) => {
                    const n = mv(i, j);
                    return <td key={j} className={`${!n ? "text-slate-300" : j > i ? "bg-green-50 text-green-800" : j < i ? "bg-red-50 text-red-700" : ""}`}>{n || "·"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {sessions.length > 1 && (
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Subjek merentas sesi (NG akhir sesi)</h2>
          <table className="tbl mt-3">
            <thead><tr><th>Program</th><th>Subjek</th>{sessions.map((s) => <th key={s} className="text-right">{s}</th>)}</tr></thead>
            <tbody>
              {acrossKeys.map((k) => {
                const [lbl, sub] = k.split("|");
                return (
                  <tr key={k}>
                    <td className="text-slate-500">{lbl}</td><td className="font-medium">{sub}</td>
                    {sessions.map((s) => <td key={s} className="text-right">{f2(across.find((a) => a.session === s && a.subject === sub && a.aliran_label === lbl)?.ng)}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
