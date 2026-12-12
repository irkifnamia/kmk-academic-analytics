import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { PageHeader, Card, Filters, fmt } from "@/components/ui";
import { TrendLines, CompareBars } from "@/components/charts";
import { PROG_COLOR } from "@/components/palette";
import { isDemo, SESSION_ORDER } from "@/lib/sessionName";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trend" };

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const BANDS = ["< 3.00", "3.00–3.49", "3.50–3.74", "3.75–3.99", "4.00"];
const bandSql = (col: string) => `case when ${col} < 3 then 0 when ${col} < 3.5 then 1 when ${col} < 3.75 then 2 when ${col} < 4 then 3 else 4 end`;

export default async function TrendsPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const sessions = (await q<{ code: string }>(`select code from academic_session order by ${SESSION_ORDER}`)).map((r) => r.code);
  // Session-to-session lines compare real sessions with each other, and demo sessions with each other, never one with the other.
  const trend = sessions.filter((s) => isDemo(s) === isDemo(session)).reverse(); // oldest first

  const seriesP = q<{ session: string; term: number; pngs: string; pct4: string; ng: string | null; pct_etr: string | null }>(
    `select st.session, st.term, avg(st.pngs) pngs, 100.0 * avg((st.pngs >= 4)::int) pct4,
            (select avg(ng) from v_result v where v.session = st.session and v.term = st.term) ng,
            (select 100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) from v_result v where v.session = st.session and v.term = st.term) pct_etr
     from student_term st where st.session = any($1) group by st.session, st.term order by st.session, st.term`, [trend]);
  const byProgP = q<{ session: string; term: number; label: string; pngs: string }>(
    `select st.session, st.term, a.label, avg(st.pngs) pngs from student_term st
     join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric join aliran a on a.code = e.aliran
     where st.session = any($1) group by 1, 2, 3 order by 1, 2`, [trend]);

  const subjP = q<{ subject: string; aliran_label: string; ng1: string | null; ng2: string | null; etr1: string | null; etr2: string | null }>(
    `select subject, aliran_label,
            avg(ng) filter (where term = 1) ng1, avg(ng) filter (where term = 2) ng2,
            100.0 * avg((ng >= etr_ng)::int) filter (where term = 1 and etr_ng is not null) etr1,
            100.0 * avg((ng >= etr_ng)::int) filter (where term = 2 and etr_ng is not null) etr2
     from v_result where session = $1 group by subject, aliran_label order by aliran_label, subject`, [session]);

  const acrossP = q<{ subject: string; aliran_label: string; session: string; ng: string }>(
    `select subject, aliran_label, session, avg(ng) ng from v_result
     where session = any($1) and (term = 2 or not exists (select 1 from result r where r.session = v_result.session and r.exam = 'PSPM2'))
     group by subject, aliran_label, session`, [trend]);

  const moveP = q<{ b1: number; b2: number; n: number }>(
    `select ${bandSql("a.pngs")} b1, ${bandSql("b.pngs")} b2, count(*)::int n
     from student_term a join student_term b on b.session = a.session and b.matric = a.matric and b.term = 2
     where a.session = $1 and a.term = 1 group by 1, 2`, [session]);
  // Diagnostic journey within the session: D1 → D2 → PSPM for each semester, by programme (min NG) and overall (% lulus)
  const journeyP = q<{ term: number; step: string; label: string | null; ng: string | null; pass: string | null }>(
    `select term, 'D' || test step, aliran_label label, avg(ng) ng, 100.0 * avg(is_pass::int) pass
     from v_diag where session = $1 group by grouping sets ((term, test, aliran_label), (term, test))
     union all
     select term, 'P' step, aliran_label label, avg(ng) ng, 100.0 * avg((ng >= 2)::int) pass
     from v_result where session = $1 group by grouping sets ((term, aliran_label), (term))`, [session]);
  const [series, byProg, subj, across, move, journey] = await Promise.all([seriesP, byProgP, subjP, acrossP, moveP, journeyP]);
  const steps = [1, 2].flatMap((t) => [["D1", "D1"], ["D2", "D2"], ["P", "PSPM"]].map(([k, l]) => ({ t, k, label: `${l} ${t === 1 ? "I" : "II"}` })))
    .filter((x) => journey.some((j) => j.term === x.t && j.step === x.k));
  const jv = (t: number, k: string, label: string | null, f: "ng" | "pass") => {
    const r = journey.find((j) => j.term === t && j.step === k && j.label === label);
    return r && r[f] !== null ? Number(r[f]) : null;
  };
  const jRows = steps.map((x) => ({ label: x.label, ...Object.fromEntries(Object.keys(SHORT).map((l) => [l, jv(x.t, x.k, l, "ng")])), pass: jv(x.t, x.k, null, "pass"), all: jv(x.t, x.k, null, "ng") }));
  const hasDiag = journey.some((j) => j.step !== "P");
  const pt = (s: { session: string; term: number }) => `${trend.length > 1 ? s.session.slice(2, 4) + "/" + s.session.slice(7) + " " : ""}${s.term === 1 ? "Sem I/III" : "Sem II/IV"}`;
  const points = [...new Set(series.map(pt))];
  const progRows = points.map((p) => ({
    label: p, ...Object.fromEntries(Object.keys(SHORT).map((l) => [l, (() => { const r = byProg.find((b) => pt(b) === p && b.label === l); return r ? Number(r.pngs) : null; })()])),
  }));
  const acrossKeys = [...new Set(across.map((a) => `${a.aliran_label}|${a.subject}`))].sort();
  const mv = (i: number, j: number) => move.find((m) => m.b1 === i && m.b2 === j)?.n ?? 0;
  const mvMax = Math.max(1, ...move.map((m) => m.n));
  const up = move.filter((m) => m.b2 > m.b1).reduce((a, m) => a + m.n, 0);
  const down = move.filter((m) => m.b2 < m.b1).reduce((a, m) => a + m.n, 0);
  const same = move.filter((m) => m.b2 === m.b1).reduce((a, m) => a + m.n, 0);

  const sRows = series.map((s) => ({ label: pt(s), pngs: Number(s.pngs), pct4: Number(s.pct4), ng: s.ng === null ? null : Number(s.ng), etr: s.pct_etr === null ? null : Number(s.pct_etr) }));

  return (
    <>
      <PageHeader title="Trend" sub={`Perubahan dari Sem I ke Sem II, dan dari sesi ke sesi.${trend.length < 2 ? " Perbandingan antara sesi muncul selepas data sesi seterusnya dimuat naik." : ""}`}>
        {sessions.length > 1 && (
          <Filters>
            <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          </Filters>
        )}
      </PageHeader>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Min PNGS dan NG subjek">
          <TrendLines rows={sRows} domain={[3.4, 4]} series={[{ key: "pngs", label: "Min PNGS", color: "#3b47b0" }, { key: "ng", label: "Min NG subjek", color: "#c99000" }]} />
        </Card>
        <Card title="Peratus pelajar">
          <TrendLines rows={sRows} pct domain={[0, 100]} series={[{ key: "etr", label: "Capai sasaran", color: "#3b47b0" }, { key: "pct4", label: "PNGS 4.00", color: "#e0242b" }]} />
        </Card>
        <Card title="PNGS mengikut program">
          <TrendLines rows={progRows} domain={[3.4, 4]} series={Object.keys(SHORT).map((l) => ({ key: l, label: SHORT[l], color: PROG_COLOR[l] }))} />
        </Card>
        {hasDiag && (
          <Card title="Perjalanan: Diagnostik ke PSPM" hint="Min NG mengikut program: D1 → D2 → PSPM bagi setiap semester.">
            <TrendLines rows={jRows} domain={[2.5, 4]} series={Object.keys(SHORT).map((l) => ({ key: l, label: SHORT[l], color: PROG_COLOR[l] }))} />
          </Card>
        )}
        {hasDiag && (
          <Card title="Lulus (C ke atas): Diagnostik ke PSPM" hint="Peratus gred C ke atas bagi semua pelajar.">
            <TrendLines rows={jRows} pct domain={[50, 100]} series={[{ key: "pass", label: "% lulus", color: "#3b47b0" }]} />
          </Card>
        )}
        <Card title="Pergerakan PNGS pelajar" hint={`Baris = Sem I/III, lajur = Sem II/IV. Naik ${up} · kekal ${same} · turun ${down}.`}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-center text-xs tabular-nums">
              <thead><tr><th className="text-left font-medium text-muted">I → II</th>{BANDS.map((b) => <th key={b} className="font-semibold text-navy-900">{b}</th>)}</tr></thead>
              <tbody>{BANDS.map((b, i) => (
                <tr key={b}>
                  <td className="whitespace-nowrap text-left font-semibold text-navy-900">{b}</td>
                  {BANDS.map((_, j) => {
                    const n = mv(i, j), a = n ? 0.15 + 0.85 * (n / mvMax) : 0;
                    const rgb = j > i ? "44,54,145" : j < i ? "224,36,43" : "93,100,130";
                    return <td key={j} className="h-10 rounded-md" style={{ background: n ? `rgba(${rgb},${a})` : "#f5f6fa", color: a > 0.5 ? "#fff" : "#1a1f3d" }}>{n || ""}</td>;
                  })}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="hint mt-2">Biru = naik band, merah = turun band, kelabu = kekal.</p>
        </Card>
      </div>

      <Card className="mt-6" title={`NG subjek: Sem I/III berbanding Sem II/IV (${session})`}>
        <CompareBars names={["Sem I / III", "Sem II / IV"]} colors={["#3b47b0", "#c99000"]}
          rows={subj.map((s) => ({ label: `${s.subject} ${SHORT[s.aliran_label]}`, kmk: s.ng1 === null ? null : Number(s.ng1), bmkpm: s.ng2 === null ? null : Number(s.ng2) }))} />
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-navy-700">Jadual perubahan</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Program</th><th>Subjek</th><th className="num">NG I</th><th className="num">NG II</th><th className="num">Δ NG</th><th className="num">Capai sasaran I</th><th className="num">Capai sasaran II</th><th className="num">Δ capai sasaran</th></tr></thead>
              <tbody>{subj.map((s) => {
                const d1 = s.ng1 && s.ng2 ? Number(s.ng2) - Number(s.ng1) : null;
                const d2 = s.etr1 && s.etr2 ? Number(s.etr2) - Number(s.etr1) : null;
                return (
                  <tr key={s.aliran_label + s.subject}>
                    <td className="text-muted">{SHORT[s.aliran_label]}</td><td><Link href={listHref({ session, sub: s.subject, p: s.aliran_label })} className="font-semibold text-navy-700 hover:underline">{s.subject}</Link></td>
                    <td className="num">{fmt.n2(s.ng1)}</td><td className="num">{fmt.n2(s.ng2)}</td><td className={`num ${fmt.tone(d1, 0.005)}`}>{fmt.sign(d1)}</td>
                    <td className="num">{fmt.n1(s.etr1)}</td><td className="num">{fmt.n1(s.etr2)}</td><td className={`num ${fmt.tone(d2, 0.05)}`}>{d2 === null ? "—" : `${d2 >= 0 ? "+" : "−"}${Math.abs(d2).toFixed(1)}`}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </details>
      </Card>

      {trend.length > 1 && (
        <Card className="mt-6" title="Subjek merentas sesi" hint="NG akhir sesi">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Program</th><th>Subjek</th>{trend.map((s) => <th key={s} className="num">{s}</th>)}</tr></thead>
              <tbody>{acrossKeys.map((k) => {
                const [lbl, sub] = k.split("|");
                return (
                  <tr key={k}><td className="text-muted">{SHORT[lbl]}</td><td className="font-semibold text-navy-900">{sub}</td>
                    {trend.map((s) => <td key={s} className="num">{fmt.n2(across.find((a) => a.session === s && a.subject === sub && a.aliran_label === lbl)?.ng)}</td>)}</tr>
                );
              })}</tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
