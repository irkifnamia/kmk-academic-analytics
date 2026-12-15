import Link from "next/link";
import { requireUser, pageSession, seesDemo } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { PageHeader, Card, Filters, MultiSelect, Empty, fmt } from "@/components/ui";
import { TrendLines, CompareBars } from "@/components/charts";
import { PROG_COLOR } from "@/components/palette";
import { isDemo, SESSION_ORDER, NOT_DEMO } from "@/lib/sessionName";
import { loadTrend, trendChoices } from "@/lib/trend";
import { pick, picks } from "@/lib/multi";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trend" };

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const BANDS = ["< 3.00", "3.00–3.49", "3.50–3.74", "3.75–3.99", "4.00"];
const title = (x: string) => x.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export default async function TrendsPage({ searchParams }: { searchParams: Promise<{ session?: string; prog?: string; sis?: string; jur?: string; u?: string; sub?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const [sessions, choices] = await Promise.all([
    q<{ code: string }>(`select code from academic_session ${(await seesDemo()) ? "" : `where ${NOT_DEMO}`} order by ${SESSION_ORDER}`).then((r) => r.map((x) => x.code)),
    trendChoices(session),
  ]);
  // Session-to-session lines compare real sessions with each other, and demo sessions with each other, never one with the other.
  const trend = sessions.filter((s) => isDemo(s) === isDemo(session)).reverse(); // oldest first

  const units = [...new Set(choices.map((c) => c.unit))].sort();
  const u = pick(sp.u, units);
  const subjects = choices.filter((c) => !u || picks(u).includes(c.unit)).map((c) => c.subject);
  // Program (SDS / SES) narrows the sistem choices; with no sistem picked it stands for all of that program's sistems
  const prog = pick(sp.prog, ["SDS", "SES"]);
  const sisOpts = SISTEM_ORDER.filter((x) => !prog || picks(prog).includes(x.split("-")[0]));
  const sisPicked = pick(sp.sis, sisOpts);
  const f = { sis: sisPicked || (prog ? sisOpts.join(",") : ""), jur: pick(sp.jur, JURUSAN_ORDER), u, sub: pick(sp.sub, subjects) };
  const { series, byProg, subj, across, move, journey } = await loadTrend(session, trend, f);
  const progs = Object.keys(SHORT).filter((l) => !f.sis || picks(f.sis).includes(l));
  const filtered = !!(f.sis || f.jur || f.u || f.sub);
  const steps = [1, 2].flatMap((t) => [["D1", "D1"], ["D2", "D2"], ["D3", "D3"], ["P", "PSPM"]].map(([k, l]) => ({ t, k, label: `${l} ${t === 1 ? "I" : "II"}` })))
    .filter((x) => journey.some((j) => j.term === x.t && j.step === x.k));
  const jv = (t: number, k: string, label: string | null, f: "ng" | "pass") => {
    const r = journey.find((j) => j.term === t && j.step === k && j.label === label);
    return r && r[f] !== null ? Number(r[f]) : null;
  };
  const jRows = steps.map((x) => ({ label: x.label, ...Object.fromEntries(progs.map((l) => [l, jv(x.t, x.k, l, "ng")])), pass: jv(x.t, x.k, null, "pass"), all: jv(x.t, x.k, null, "ng") }));
  const hasDiag = journey.some((j) => j.step !== "P");
  const pt = (s: { session: string; term: number }) => `${trend.length > 1 ? s.session.slice(2, 4) + "/" + s.session.slice(7) + " " : ""}${s.term === 1 ? "Sem I/III" : "Sem II/IV"}`;
  const points = [...new Set(series.map(pt))];
  const progRows = points.map((p) => ({
    label: p, ...Object.fromEntries(progs.map((l) => [l, (() => { const r = byProg.find((b) => pt(b) === p && b.label === l); return r ? Number(r.pngs) : null; })()])),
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
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <MultiSelect name="u" value={f.u} all="Semua unit" label="Unit" options={units.map((x) => ({ value: x, label: title(x) }))} />
          <MultiSelect name="sub" value={f.sub} all="Semua subjek" label="Subjek" options={subjects.map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="prog" value={prog} all="Semua program" label="Program" options={["SDS", "SES"].map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="sis" value={sisPicked} all="Semua sistem" label="Sistem" options={sisOpts.map((x) => ({ value: x, label: SISTEM[x] }))} />
          <MultiSelect name="jur" value={f.jur} all="Semua jurusan" label="Jurusan" options={JURUSAN_ORDER.map((x) => ({ value: x, label: jur(x) }))} />
        </Filters>
      </PageHeader>

      {!series.length && !subj.length ? <Empty>Tiada keputusan untuk pilihan ini.</Empty> : (<>
      {filtered && <p className="hint mb-4">PNGS ialah purata pelajar: penapis unit dan subjek memilih pelajar yang mengambil subjek itu. NG, capai sasaran dan diagnostik hanya mengira subjek yang dipilih.</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Min PNGS dan NG subjek">
          <TrendLines rows={sRows} domain={[3.4, 4]} series={[{ key: "pngs", label: "Min PNGS", color: "#3b47b0" }, { key: "ng", label: "Min NG subjek", color: "#c99000" }]} />
        </Card>
        <Card title="Peratus pelajar">
          <TrendLines rows={sRows} pct domain={[0, 100]} series={[{ key: "etr", label: "Capai sasaran", color: "#3b47b0" }, { key: "pct4", label: "PNGS 4.00", color: "#e0242b" }]} />
        </Card>
        <Card title="PNGS mengikut program">
          <TrendLines rows={progRows} domain={[3.4, 4]} series={progs.map((l) => ({ key: l, label: SHORT[l], color: PROG_COLOR[l] }))} />
        </Card>
        {hasDiag && (
          <Card title="Perjalanan: Diagnostik ke PSPM" hint="Min NG mengikut program: D1 → D2 → D3 (jika ada) → PSPM bagi setiap semester.">
            <TrendLines rows={jRows} domain={[2.5, 4]} series={progs.map((l) => ({ key: l, label: SHORT[l], color: PROG_COLOR[l] }))} />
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
      </>)}
    </>
  );
}
