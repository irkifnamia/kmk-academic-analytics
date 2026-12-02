import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

type Row = {
  term: number; aliran_label: string; subject: string; unit: string; n: number;
  ng: string; pct_a: string; ng_bmkpm: string | null; score: string | null;
};

const fmt = (v: string | number | null | undefined, d = 2) =>
  v === null || v === undefined ? "—" : Number(v).toFixed(d);

export default async function Home({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const user = await requireUser();
  const sessions = (await q<{ code: string }>(`select code from academic_session order by code desc`)).map((r) => r.code);
  const { session = (await currentSession()) ?? sessions[0] } = await searchParams;

  if (!session) {
    return (
      <div className="card">
        <h1 className="text-xl font-semibold">Selamat datang</h1>
        <p className="mt-2 text-sm text-slate-500">
          Belum ada data.{" "}
          {user.role === "admin" ? <Link className="text-brand underline" href="/admin/data">Import data sekarang</Link> : "Admin akan memuat naik data tidak lama lagi."}
        </p>
      </div>
    );
  }

  const [tiles] = await q<{ students: number; sds: number; ses: number; lecturers: number; pngs2: string | null }>(
    `select
       (select count(distinct matric) from enrolment where session = $1)::int as students,
       (select count(distinct e.matric) from enrolment e join aliran a on a.code = e.aliran where e.session = $1 and a.programme = 'SDS')::int as sds,
       (select count(distinct e.matric) from enrolment e join aliran a on a.code = e.aliran where e.session = $1 and a.programme = 'SES')::int as ses,
       (select count(distinct staff_id) from teaching where session = $1)::int as lecturers,
       (select avg(pngs) from student_term where session = $1 and term = 2) as pngs2`,
    [session]);

  const rows = await q<Row>(
    `select v.term, v.aliran_label, v.subject, v.unit, count(*)::int n,
            avg(v.ng) ng, 100.0 * avg((v.grade = 'A')::int) pct_a,
            b.ng_bmkpm, avg(v.score) score
     from v_result v
     left join benchmark b on b.session = v.session and b.term = v.term
                          and b.aliran_label = v.aliran_label and b.subject = v.subject
     where v.session = $1
     group by v.term, v.aliran_label, v.subject, v.unit, b.ng_bmkpm
     order by v.term, v.aliran_label, v.unit, v.subject`,
    [session]);

  const bands = await q<{ term: number; band: string; n: number }>(
    `select term, band, count(*)::int n from v_result where session = $1 and band is not null group by 1,2`,
    [session]);
  const bandOrder = ["A*", "A", "B", "C", "D"];
  const bandTotal = (t: number) => bands.filter((b) => b.term === t).reduce((s, b) => s + b.n, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Ringkasan sesi {session}</h1>
          <p className="mt-1 text-sm text-slate-500">Nilai gred (NG) KMK berbanding purata BMKPM, dan pencapaian berbanding TOV.</p>
        </div>
        {sessions.length > 1 && (
          <form className="flex gap-2">
            <select name="session" defaultValue={session} className="input py-1">
              {sessions.map((s) => <option key={s}>{s}</option>)}
            </select>
            <button className="btn-ghost">Tukar</button>
          </form>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Pelajar", tiles.students, `SDS ${tiles.sds} · SES ${tiles.ses}`],
          ["Pensyarah", tiles.lecturers, "mengajar sesi ini"],
          ["Purata PNGS Sem II/IV", fmt(tiles.pngs2), "semua aliran"],
          ["Subjek dianalisis", new Set(rows.map((r) => r.subject)).size, "tidak termasuk W & DE"],
        ].map(([label, value, sub]) => (
          <div key={String(label)} className="card">
            <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-1 text-3xl font-semibold text-brand">{value}</p>
            <p className="text-xs text-slate-400">{sub}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="font-semibold">Taburan pencapaian (NG PSPM − NG TOV)</h2>
        <div className="mt-4 space-y-3">
          {[1, 2].map((t) => {
            const tot = bandTotal(t);
            if (!tot) return null;
            return (
              <div key={t} className="flex items-center gap-3 text-xs">
                <span className="w-16 text-slate-500">PSPM {t}</span>
                <div className="flex h-6 flex-1 overflow-hidden rounded">
                  {bandOrder.map((b, i) => {
                    const n = bands.find((x) => x.term === t && x.band === b)?.n ?? 0;
                    const pct = (100 * n) / tot;
                    return (
                      <div key={b} title={`${b}: ${n} (${pct.toFixed(1)}%)`}
                        style={{ width: `${pct}%`, opacity: 1 - i * 0.17 }}
                        className="flex items-center justify-center bg-brand text-white">
                        {pct > 6 ? `${b} ${pct.toFixed(0)}%` : ""}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <p className="text-xs text-slate-400">A* ≥ +0.67 · A ≥ +0.33 · B ≥ 0 · C ≥ −0.33 · D &lt; −0.33</p>
        </div>
      </div>

      {[1, 2].map((t) => {
        const tr = rows.filter((r) => r.term === t);
        if (!tr.length) return null;
        return (
          <div key={t} className="card overflow-x-auto">
            <h2 className="font-semibold">PSPM {t} — prestasi subjek</h2>
            <table className="tbl mt-3">
              <thead>
                <tr>
                  <th>Program</th><th>Subjek</th><th>Unit</th><th className="text-right">Calon</th>
                  <th className="text-right">NG KMK</th><th className="text-right">NG BMKPM</th>
                  <th className="text-right">Beza</th><th className="text-right">% A</th>
                  <th className="text-right">Skor vs TOV</th>
                </tr>
              </thead>
              <tbody>
                {tr.map((r) => {
                  const diff = r.ng_bmkpm === null ? null : Number(r.ng) - Number(r.ng_bmkpm);
                  return (
                    <tr key={`${r.aliran_label}-${r.subject}`}>
                      <td>{r.aliran_label}</td>
                      <td className="font-medium">{r.subject}</td>
                      <td className="text-slate-500">{r.unit}</td>
                      <td className="text-right">{r.n}</td>
                      <td className="text-right font-medium">{fmt(r.ng)}</td>
                      <td className="text-right text-slate-500">{fmt(r.ng_bmkpm)}</td>
                      <td className={`text-right ${diff === null ? "" : diff >= 0 ? "text-green-700" : "text-red-600"}`}>
                        {diff === null ? "—" : `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}`}
                      </td>
                      <td className="text-right">{fmt(r.pct_a, 1)}</td>
                      <td className="text-right">{fmt(r.score)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
