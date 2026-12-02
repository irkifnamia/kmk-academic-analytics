import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { analyse } from "@/lib/itemstats";

export const dynamic = "force-dynamic";
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "—");
const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "—");

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ session?: string; id?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const tests = await q<{ id: number; name: string; subject: string; term: number; n: number }>(
    `select a.id, a.name, a.subject, a.term, (select count(distinct matric)::int from item_score s where s.assessment_id = a.id) n
     from assessment a where a.session = $1 order by a.term, a.subject, a.name`, [session]);
  const id = tests.some((t) => String(t.id) === sp.id) ? Number(sp.id) : tests[0]?.id;
  const test = tests.find((t) => t.id === id);

  if (!test) {
    return (
      <div className="card">
        <h1 className="text-xl font-semibold">Analisis item</h1>
        <p className="mt-2 text-sm text-slate-500">
          Belum ada ujian dimuat naik untuk sesi {session}.{" "}
          {user.role === "admin" ? <Link href="/admin/data" className="text-brand underline">Muat naik markah item di halaman Data.</Link> : "Admin akan memuat naik markah ujian."}
        </p>
      </div>
    );
  }

  const items = await q<{ no: number; max: string; topic: string | null }>(
    `select item_no no, max_mark max, topic from assessment_item where assessment_id = $1 order by item_no`, [id]);
  const rows = await q<{ matric: string; no: number; mark: string }>(
    `select matric, item_no no, mark from item_score where assessment_id = $1`, [id]);
  const scores = new Map<string, Map<number, number>>();
  for (const r of rows) {
    if (!scores.has(r.matric)) scores.set(r.matric, new Map());
    scores.get(r.matric)!.set(r.no, Number(r.mark));
  }
  const st = analyse(items.map((i) => ({ no: i.no, max: Number(i.max), topic: i.topic })), scores);
  const histMax = Math.max(1, ...st.hist.map((h) => h.n));

  // Topic summary and class comparison (percentage of marks)
  const topics = await q<{ topic: string; items: number; pct: string }>(
    `select coalesce(i.topic, '—') topic, count(distinct i.item_no)::int items, 100.0 * sum(s.mark) / sum(i.max_mark) pct
     from item_score s join assessment_item i on i.assessment_id = s.assessment_id and i.item_no = s.item_no
     where s.assessment_id = $1 group by 1 order by 3`, [id]);
  const classes = await q<{ class: string; n: number; pct: string; pngs: string | null }>(
    `select e.class, count(distinct s.matric)::int n, 100.0 * sum(s.mark) / sum(i.max_mark) pct
     from item_score s join assessment_item i on i.assessment_id = s.assessment_id and i.item_no = s.item_no
     join assessment a on a.id = s.assessment_id
     join enrolment e on e.session = a.session and e.term = a.term and e.matric = s.matric
     where s.assessment_id = $1 group by e.class order by 3 desc`, [id]);

  const pColor = (p: number) => (p > 0.9 || p < 0.3 ? "text-accent font-medium" : "");
  const dColor = (d: number) => (d < 0.2 ? "text-red-600 font-medium" : d >= 0.4 ? "text-green-700" : "");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Analisis item</h1>
          <p className="mt-1 text-sm text-slate-500">Kesukaran (p), diskriminasi (D), korelasi item–jumlah dan kebolehpercayaan (α Cronbach) bagi ujian dalaman.</p>
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="session" value={session} />
          <select name="id" defaultValue={String(id)} className="input w-auto py-1.5">
            {tests.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.subject} · Sem {t.term} ({t.n})</option>)}
          </select>
          <button className="btn-ghost">Pilih</button>
        </form>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Calon", String(st.n), `${st.k} soalan`],
          ["Purata", `${f1(st.mean)} / ${st.maxTotal}`, `${f1(st.meanPct)}%`],
          ["Sisihan piawai", f1(st.sd), "markah"],
          ["α Cronbach", f2(st.alpha), st.alpha >= 0.8 ? "baik" : st.alpha >= 0.7 ? "memadai" : "rendah"],
          ["SEM", f1(st.sem), "ralat piawai pengukuran"],
          ["Item ditanda", String(st.items.filter((i) => i.flags.length).length), "perlu semakan"],
        ].map(([l, v, s]) => (
          <div key={l} className="card">
            <p className="text-xs uppercase tracking-wide text-slate-500">{l}</p>
            <p className="mt-1 text-2xl font-semibold text-brand">{v}</p>
            <p className="text-xs text-slate-400">{s}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr_1fr]">
        <div className="card">
          <h2 className="font-semibold">Taburan markah</h2>
          <div className="mt-4 flex h-40 items-end gap-1">
            {st.hist.map((h, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] text-slate-500">{h.n || ""}</span>
                <div className="w-full rounded-t bg-brand" style={{ height: `${(100 * h.n) / histMax}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>0</span><span>{st.maxTotal / 2}</span><span>{st.maxTotal}</span></div>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Mengikut topik</h2>
          <table className="tbl mt-2"><thead><tr><th>Topik</th><th className="text-right">Soalan</th><th className="text-right">% markah</th></tr></thead>
            <tbody>{topics.map((t) => (
              <tr key={t.topic}><td>{t.topic}</td><td className="text-right">{t.items}</td><td className="text-right font-medium">{f1(Number(t.pct))}</td></tr>
            ))}</tbody></table>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Mengikut kelas</h2>
          <table className="tbl mt-2"><thead><tr><th>Kelas</th><th className="text-right">Calon</th><th className="text-right">% markah</th></tr></thead>
            <tbody>{classes.map((c) => (
              <tr key={c.class}><td>{c.class}</td><td className="text-right">{c.n}</td><td className="text-right font-medium">{f1(Number(c.pct))}</td></tr>
            ))}</tbody></table>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Statistik item</h2>
        <table className="tbl mt-3">
          <thead><tr><th>Soalan</th><th>Topik</th><th className="text-right">Penuh</th><th className="text-right">Purata</th>
            <th className="text-right">p</th><th className="text-right">D</th><th className="text-right">r item–jumlah</th>
            <th className="text-right">α jika dibuang</th><th className="text-right">% sifar</th><th className="text-right">% penuh</th><th>Catatan</th></tr></thead>
          <tbody>
            {st.items.map((i) => (
              <tr key={i.no} className={i.flags.length ? "bg-amber-50/50" : ""}>
                <td className="font-medium">S{i.no}</td>
                <td className="text-xs text-slate-500">{i.topic ?? "—"}</td>
                <td className="text-right">{i.max}</td>
                <td className="text-right">{f2(i.mean)}</td>
                <td className={`text-right ${pColor(i.p)}`}>{f2(i.p)}</td>
                <td className={`text-right ${dColor(i.D)}`}>{f2(i.D)}</td>
                <td className={`text-right ${i.rit < 0.15 ? "text-red-600" : ""}`}>{f2(i.rit)}</td>
                <td className={`text-right ${i.alphaIfDeleted > st.alpha + 0.01 ? "text-red-600" : "text-slate-500"}`}>{f2(i.alphaIfDeleted)}</td>
                <td className="text-right text-slate-500">{f1(i.zeroPct)}</td>
                <td className="text-right text-slate-500">{f1(i.fullPct)}</td>
                <td className="text-xs text-accent">{i.flags.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-400">
          p: 0.30–0.90 sesuai. D: ≥ 0.40 sangat baik, 0.20–0.39 memadai, &lt; 0.20 lemah. r item–jumlah dikira tanpa item itu sendiri.
          Kumpulan atas/bawah = 27% calon ikut jumlah markah.
        </p>
      </div>
    </div>
  );
}
