import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { studentScope, PNGS_BINS } from "@/lib/students";

export const dynamic = "force-dynamic";

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
type Search = { session?: string; t?: string; prog?: string; aliran?: string; g?: string; r?: string; s?: string };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const sessions = (await q<{ code: string }>(`select code from academic_session order by code desc`)).map((r) => r.code);
  const hasT2 = (await q<{ n: number }>(`select count(*)::int n from student_term where session = $1 and term = 2`, [session]))[0].n > 0;
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const prog = PROGS.includes(sp.prog ?? "") ? sp.prog! : "";
  const aliranList = await q<{ code: string; jurusan: string; label: string }>(`select code, jurusan, label from aliran order by code`);
  const aliran = aliranList.some((a) => a.code === sp.aliran) ? sp.aliran! : "";
  const g = sp.g === "L" || sp.g === "P" ? sp.g : "";
  const risk = Math.min(4, Math.max(0, Number(sp.r ?? 3) || 3));
  const search = (sp.s ?? "").trim().toUpperCase();

  // Common filter over student_term (st) + enrolment (e) + aliran (a) + student (s)
  const filt = `st.session = $1 and st.term = $2 and ($3 = '' or a.label = $3) and ($4 = '' or e.aliran = $4) and ($5 = '' or s.gender = $5)`;
  const from = `from student_term st
    join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
    join aliran a on a.code = e.aliran
    join student s on s.matric = st.matric`;
  const P = [session, term, prog, aliran, g];

  const [k] = await q<Record<string, string>>(
    `select count(*) n, avg(st.pngs) pngs, avg(st.pngk) pngk,
            100.0 * avg((st.pngs >= 4)::int) pct4, 100.0 * avg((st.pngs >= 3.5)::int) pct35,
            count(*) filter (where st.pngs < $6) risk,
            count(*) filter (where s.gender = 'L') l, count(*) filter (where s.gender = 'P') p,
            avg(st.pngs) filter (where s.gender = 'L') pngs_l, avg(st.pngs) filter (where s.gender = 'P') pngs_p
     ${from} where ${filt}`, [...P, risk]);

  const dist = await q<{ bin: number; n: number }>(
    `select width_bucket(st.pngs, array[2, 2.5, 3, 3.25, 3.5, 3.75, 4]) bin, count(*)::int n ${from} where ${filt} group by 1`, P);
  const distMax = Math.max(1, ...dist.map((d) => d.n));

  const byAliran = await q<{
    aliran: string; jurusan: string; label: string; n: number; p1: string | null; p2: string | null; pngk: string | null;
    pct4: string; risk: number; pl: string | null; pp: string | null;
  }>(
    `select e.aliran, a.jurusan, a.label, count(*)::int n,
            (select avg(pngs) from student_term x join enrolment y on y.session = x.session and y.term = x.term and y.matric = x.matric
              where x.session = $1 and x.term = 1 and y.aliran = e.aliran) p1,
            (select avg(pngs) from student_term x join enrolment y on y.session = x.session and y.term = x.term and y.matric = x.matric
              where x.session = $1 and x.term = 2 and y.aliran = e.aliran) p2,
            avg(st.pngk) pngk, 100.0 * avg((st.pngs >= 4)::int) pct4, count(*) filter (where st.pngs < $6)::int risk,
            avg(st.pngs) filter (where s.gender = 'L') pl, avg(st.pngs) filter (where s.gender = 'P') pp
     ${from} where ${filt} group by e.aliran, a.jurusan, a.label order by e.aliran`, [...P, risk]);

  const byClass = await q<{
    class: string; n: number; pngs: string; pngk: string; pct4: string; risk: number; mix: Record<string, { n: number; pngs: number }>;
  }>(
    `select e.class, count(*)::int n, avg(st.pngs) pngs, avg(st.pngk) pngk, 100.0 * avg((st.pngs >= 4)::int) pct4,
            count(*) filter (where st.pngs < $6)::int risk,
            (select jsonb_object_agg(lbl, jsonb_build_object('n', c, 'pngs', round(m, 2))) from (
               select a2.label lbl, count(*) c, avg(st2.pngs) m from student_term st2
               join enrolment e2 on e2.session = st2.session and e2.term = st2.term and e2.matric = st2.matric
               join aliran a2 on a2.code = e2.aliran
               where st2.session = $1 and st2.term = $2 and e2.class = e.class group by a2.label) z) mix
     ${from} where ${filt} group by e.class order by avg(st.pngs) desc`, [...P, risk]);

  // Students needing attention (names scoped)
  const scope = studentScope(user, 7);
  const attention = await q<{
    matric: string; name: string; class: string; aliran: string; pngs1: string | null; pngs2: string | null; pngk: string | null;
    weak: string | null; reason: string;
  }>(
    `with base as (
       select s.matric, s.name, e.class, e.aliran, st.pngs, st.pngk,
              (select pngs from student_term x where x.session = st.session and x.term = 1 and x.matric = st.matric) pngs1,
              (select pngs from student_term x where x.session = st.session and x.term = 2 and x.matric = st.matric) pngs2,
              (select string_agg(v.subject || ' ' || v.grade, ', ' order by v.ng) from v_result v
                 where v.session = st.session and v.term = st.term and v.matric = st.matric and v.ng < 3) weak
       ${from} where ${filt} and ${scope.sql}
         and ($8 = '' or s.matric ilike $8 || '%' or s.name ilike '%' || $8 || '%'))
     select *, concat_ws(' · ',
              case when pngs < $6 then 'PNGS < ' || $6 end,
              case when pngs2 - pngs1 <= -0.3 then 'menurun ' || to_char(pngs2 - pngs1, 'FM0.00') end) reason
     from base
     where $8 <> '' or pngs < $6 or (pngs2 - pngs1) <= -0.3
     order by pngs, name limit 200`, [...P, risk, ...scope.params, search]);

  const link = (p: Partial<Search>) =>
    `/students?${new URLSearchParams({ session, t: String(term), prog, aliran, g, r: String(risk), ...p } as Record<string, string>)}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Analisis pelajar</h1>
          <p className="mt-1 text-sm text-slate-500">PNGS dan PNGK mengikut aliran, kelas dan jantina, serta pelajar yang perlu perhatian.</p>
        </div>
        <form className="flex flex-wrap gap-2">
          <select name="session" defaultValue={session} className="input w-auto py-1.5">
            {sessions.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select name="t" defaultValue={String(term)} className="input w-auto py-1.5">
            <option value="1">Sem I / III</option>
            {hasT2 && <option value="2">Sem II / IV</option>}
          </select>
          <select name="prog" defaultValue={prog} className="input w-auto py-1.5">
            <option value="">Semua program</option>
            {PROGS.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select name="aliran" defaultValue={aliran} className="input w-auto py-1.5">
            <option value="">Semua aliran</option>
            {aliranList.map((a) => <option key={a.code} value={a.code}>{a.code} {a.jurusan} ({a.label})</option>)}
          </select>
          <select name="g" defaultValue={g} className="input w-auto py-1.5">
            <option value="">L + P</option><option value="L">Lelaki</option><option value="P">Perempuan</option>
          </select>
          <button className="btn-ghost">Tapis</button>
        </form>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Pelajar", k.n, `L ${k.l} · P ${k.p}`],
          ["Purata PNGS", f2(k.pngs), `Sem ${term === 1 ? "I / III" : "II / IV"}`],
          ["Purata PNGK", f2(k.pngk), "kumulatif"],
          ["PNGS 4.00", `${f1(k.pct4)}%`, "pelajar"],
          ["PNGS ≥ 3.50", `${f1(k.pct35)}%`, "pelajar"],
          ["Perlu perhatian", k.risk, `PNGS < ${risk.toFixed(2)}`],
        ].map(([l, v, s]) => (
          <div key={String(l)} className="card">
            <p className="text-xs uppercase tracking-wide text-slate-500">{l}</p>
            <p className="mt-1 text-2xl font-semibold text-brand">{v}</p>
            <p className="text-xs text-slate-400">{s}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="card">
          <h2 className="font-semibold">Taburan PNGS</h2>
          <div className="mt-4 space-y-1.5">
            {PNGS_BINS.map((b, i) => {
              const n = dist.find((d) => d.bin === i)?.n ?? 0;
              return (
                <div key={b.label} className="flex items-center gap-2 text-xs">
                  <span className="w-20 text-right text-slate-500">{b.label}</span>
                  <div className="h-5 flex-1 rounded bg-slate-100">
                    <div className={`h-5 rounded ${b.hi <= risk ? "bg-accent" : "bg-brand"}`} style={{ width: `${(100 * n) / distMax}%` }} />
                  </div>
                  <span className="w-10 text-slate-600">{n}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Lelaki: purata {f2(k.pngs_l)} · Perempuan: purata {f2(k.pngs_p)}
          </p>
        </div>

        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Mengikut aliran</h2>
          <table className="tbl mt-3">
            <thead><tr><th>Aliran</th><th>Program</th><th className="text-right">Pelajar</th><th className="text-right">PNGS I/III</th>
              <th className="text-right">PNGS II/IV</th><th className="text-right">PNGK</th><th className="text-right">% 4.00</th>
              <th className="text-right">Perhatian</th><th className="text-right">L / P</th></tr></thead>
            <tbody>
              {byAliran.map((a) => (
                <tr key={a.aliran}>
                  <td><Link href={link({ aliran: a.aliran })} className="font-medium text-brand hover:underline">{a.aliran}</Link>
                    <span className="ml-1 text-xs text-slate-400">{a.jurusan}</span></td>
                  <td className="text-slate-500">{a.label}</td>
                  <td className="text-right">{a.n}</td>
                  <td className="text-right">{f2(a.p1)}</td>
                  <td className="text-right">{f2(a.p2)}</td>
                  <td className="text-right font-medium">{f2(a.pngk)}</td>
                  <td className="text-right">{f1(a.pct4)}</td>
                  <td className={`text-right ${a.risk ? "text-accent font-medium" : "text-slate-400"}`}>{a.risk}</td>
                  <td className="text-right text-xs text-slate-500">{f2(a.pl)} / {f2(a.pp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Mengikut kelas</h2>
        <p className="text-xs text-slate-500">Kelas H, F dan K mengandungi pelajar SDS dan SES Sem III/IV — dipaparkan bersama dan berasingan.</p>
        <table className="tbl mt-3">
          <thead><tr><th>Kelas</th><th className="text-right">Pelajar</th><th className="text-right">PNGS</th><th className="text-right">PNGK</th>
            <th className="text-right">% 4.00</th><th className="text-right">Perhatian</th><th>Ikut program (bil · PNGS)</th></tr></thead>
          <tbody>
            {byClass.map((c) => (
              <tr key={c.class}>
                <td className="font-medium">{c.class}</td>
                <td className="text-right">{c.n}</td>
                <td className="text-right font-medium">{f2(c.pngs)}</td>
                <td className="text-right">{f2(c.pngk)}</td>
                <td className="text-right">{f1(c.pct4)}</td>
                <td className={`text-right ${c.risk ? "text-accent font-medium" : "text-slate-400"}`}>{c.risk}</td>
                <td className="text-xs text-slate-500">
                  {Object.entries(c.mix ?? {}).sort().map(([l, m]) => `${l}: ${m.n} · ${Number(m.pngs).toFixed(2)}`).join("   |   ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold">Pelajar perlu perhatian</h2>
            <p className="text-xs text-slate-500">
              PNGS di bawah ambang, atau PNGS menurun 0.30 atau lebih dari Sem I ke Sem II.
              {user.role === "lecturer" && " Anda hanya melihat pelajar dalam kelas yang anda ajar."}
            </p>
          </div>
          <form className="flex gap-2">
            {Object.entries({ session, t: String(term), prog, aliran, g }).map(([k2, v]) => <input key={k2} type="hidden" name={k2} value={v} />)}
            <label className="flex items-center gap-1 text-xs text-slate-500">Ambang
              <input name="r" defaultValue={risk.toFixed(2)} className="input w-20 py-1" /></label>
            <input name="s" defaultValue={search} placeholder="Cari nama / no. matrik" className="input w-56 py-1" />
            <button className="btn-ghost">Cari</button>
          </form>
        </div>
        <table className="tbl mt-3">
          <thead><tr><th>Nama</th><th>No. matrik</th><th>Kelas</th><th>Aliran</th><th className="text-right">PNGS I</th>
            <th className="text-right">PNGS II</th><th className="text-right">PNGK</th><th>Subjek lemah (&lt; B)</th><th>Sebab</th></tr></thead>
          <tbody>
            {attention.map((s) => (
              <tr key={s.matric}>
                <td><Link href={`/students/${s.matric}?session=${encodeURIComponent(session)}`} className="text-brand hover:underline">{s.name}</Link></td>
                <td className="font-mono text-xs">{s.matric}</td>
                <td>{s.class}</td><td>{s.aliran}</td>
                <td className="text-right">{f2(s.pngs1)}</td><td className="text-right">{f2(s.pngs2)}</td>
                <td className="text-right font-medium">{f2(s.pngk)}</td>
                <td className="text-xs">{s.weak ?? "—"}</td>
                <td className="text-xs text-accent">{s.reason}</td>
              </tr>
            ))}
            {!attention.length && <tr><td colSpan={9} className="text-slate-400">Tiada pelajar dalam kategori ini.</td></tr>}
          </tbody>
        </table>
        {attention.length === 200 && <p className="mt-2 text-xs text-slate-400">200 pertama dipaparkan. Gunakan penapis untuk mengecilkan senarai.</p>}
      </div>
    </div>
  );
}
