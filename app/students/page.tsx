import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { sessionMeta } from "@/lib/meta";
import { studentScope, PNGS_BINS } from "@/lib/students";
import { PageHeader, Stat, Card, Empty, Filters, fmt, Go, ScopeNote } from "@/components/ui";
import { Histogram, GroupedBars } from "@/components/charts";
import { PROG_COLOR } from "@/components/palette";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pelajar" };

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
type Search = { session?: string; t?: string; prog?: string; aliran?: string; g?: string; r?: string; s?: string };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const meta = await sessionMeta(session);
  const sessions = meta.sessions;
  const hasT2 = meta.hasStudentT2;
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

  const kP = q<Record<string, string>>(
    `select count(*) n, avg(st.pngs) pngs, avg(st.pngk) pngk,
            100.0 * avg((st.pngs >= 4)::int) pct4, 100.0 * avg((st.pngs >= 3.5)::int) pct35,
            count(*) filter (where st.pngs < $6) risk,
            count(*) filter (where s.gender = 'L') l, count(*) filter (where s.gender = 'P') p,
            avg(st.pngs) filter (where s.gender = 'L') pngs_l, avg(st.pngs) filter (where s.gender = 'P') pngs_p
     ${from} where ${filt}`, [...P, risk]);

  const distP = q<{ bin: number; n: number }>(
    `select width_bucket(st.pngs, array[2, 2.5, 3, 3.25, 3.5, 3.75, 4]) bin, count(*)::int n ${from} where ${filt} group by 1`, P);

  const byAliranP = q<{
    aliran: string; jurusan: string; label: string; n: number; p1: string | null; p2: string | null; pngk: string | null;
    pct4: string; risk: number; pl: string | null; pp: string | null;
  }>(
    // one pass over both terms; per-term figures via filtered aggregates
    `select e.aliran, a.jurusan, a.label, (count(*) filter (where st.term = $2))::int n,
            avg(st.pngs) filter (where st.term = 1) p1, avg(st.pngs) filter (where st.term = 2) p2,
            avg(st.pngk) filter (where st.term = $2) pngk, 100.0 * avg((st.pngs >= 4)::int) filter (where st.term = $2) pct4,
            (count(*) filter (where st.term = $2 and st.pngs < $6))::int risk,
            avg(st.pngs) filter (where st.term = $2 and s.gender = 'L') pl, avg(st.pngs) filter (where st.term = $2 and s.gender = 'P') pp
     from student_term st
     join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
     join aliran a on a.code = e.aliran
     join student s on s.matric = st.matric
     where st.session = $1 and ($3 = '' or a.label = $3) and ($4 = '' or e.aliran = $4) and ($5 = '' or s.gender = $5)
     group by e.aliran, a.jurusan, a.label having count(*) filter (where st.term = $2) > 0 order by e.aliran`, [...P, risk]);

  const byClassP = q<{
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
  const attentionP = q<{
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

  const [[k], dist, byAliran, byClass, attention] = await Promise.all([kP, distP, byAliranP, byClassP, attentionP]);
  const link = (p: Partial<Search>) =>
    `/students?${new URLSearchParams({ session, t: String(term), prog, aliran, g, r: String(risk), ...p } as Record<string, string>)}`;

  const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
  const bins = PNGS_BINS.map((b, i) => ({ label: b.label, n: dist.find((d) => d.bin === i)?.n ?? 0, alert: b.hi <= risk }));
  const keep = { session, t: String(term), prog, aliran, g, r: risk.toFixed(2) };

  return (
    <>
      <PageHeader title="Analisis pelajar" sub="PNGS dan PNGK mengikut aliran, kelas dan jantina, serta pelajar yang perlu perhatian. Klik nama untuk profil pelajar dan PDF.">
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">Sem I / III</option>{hasT2 && <option value="2">Sem II / IV</option>}
          </select>
          <select name="prog" defaultValue={prog} className="input">
            <option value="">Semua program</option>{PROGS.map((p) => <option key={p} value={p}>{SHORT[p]}</option>)}
          </select>
          <select name="aliran" defaultValue={aliran} className="input">
            <option value="">Semua aliran</option>
            {aliranList.map((a) => <option key={a.code} value={a.code}>{a.code} {a.jurusan}</option>)}
          </select>
          <select name="g" defaultValue={g} className="input">
            <option value="">L + P</option><option value="L">Lelaki</option><option value="P">Perempuan</option>
          </select>
        </Filters>
      </PageHeader>
      {user.role === "lecturer" && <ScopeNote className="mb-4">Statistik dan carta di halaman ini merangkumi semua pelajar kolej (tanpa nama). Nama pelajar, carian dan senarai hanya untuk kelas yang anda ajar.</ScopeNote>}

      <form className="mb-6 flex gap-2">
        {Object.entries(keep).map(([k2, v]) => <input key={k2} type="hidden" name={k2} value={v} />)}
        <div className="relative flex-1">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input name="s" defaultValue={search} placeholder={user.role === "lecturer" ? "Cari pelajar anda: nama atau no. matrik" : "Cari pelajar: nama atau no. matrik"} className="input pl-9" />
        </div>
        <button className="btn">Cari</button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Pelajar" value={k.n} sub={`L ${k.l} · P ${k.p}`} />
        <Stat label="Min PNGS" value={fmt.n2(k.pngs)} sub={term === 1 ? "Sem I / III" : "Sem II / IV"} />
        <Stat label="Min PNGK" value={fmt.n2(k.pngk)} sub="kumulatif" />
        <Stat label="PNGS 4.00" value={fmt.pct(k.pct4)} sub="daripada pelajar" />
        <Stat label="PNGS ≥ 3.50" value={fmt.pct(k.pct35)} sub="daripada pelajar" />
        <Stat label="Perlu perhatian" value={Number(k.risk) > 0 ? <Link href={listHref({ session, t: term, p: prog, aliran, below: risk })} className="hover:underline">{k.risk}<Go /></Link> : k.risk} sub={`PNGS < ${risk.toFixed(2)}`} tone={Number(k.risk) > 0 ? "neg" : undefined} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Taburan PNGS" hint={`Tekan bar untuk senarai pelajar. Merah = di bawah ambang ${risk.toFixed(2)}. Min lelaki ${fmt.n2(k.pngs_l)}, perempuan ${fmt.n2(k.pngs_p)}.`}>
          <Histogram bins={bins} hrefs={bins.map((_, i) => listHref({ session, t: term, p: prog, aliran, bin: i }))} />
        </Card>
        <Card title="PNGS mengikut aliran" hint="Sem I/III berbanding Sem II/IV">
          <GroupedBars domain={[3, 4]} rows={byAliran.map((a) => ({ label: a.aliran, t1: a.p1 === null ? null : Number(a.p1), t2: a.p2 === null ? null : Number(a.p2) }))}
            series={[{ key: "t1", label: "Sem I / III", color: PROG_COLOR["SDS-1|2"] }, { key: "t2", label: "Sem II / IV", color: PROG_COLOR["SES-1|2"] }]} />
        </Card>
      </div>

      <Card className="mt-6" title={search ? `Hasil carian "${search}"` : `Pelajar perlu perhatian (${attention.length}${attention.length === 200 ? "+" : ""})`}
        hint={search ? undefined : `PNGS di bawah ${risk.toFixed(2)}, atau PNGS menurun 0.30 atau lebih dari Sem I ke Sem II.${user.role === "lecturer" ? " Hanya pelajar dalam kelas anda." : ""}`}
        action={!search ? (
          <form className="no-print flex items-center gap-2">
            {Object.entries({ ...keep, r: "" }).filter(([k2]) => k2 !== "r").map(([k2, v]) => <input key={k2} type="hidden" name={k2} value={v} />)}
            <label className="text-xs text-muted" htmlFor="r">Ambang</label>
            <input id="r" name="r" defaultValue={risk.toFixed(2)} inputMode="decimal" className="input w-20 py-1" />
          </form>
        ) : undefined}>
        {!attention.length ? <Empty>{user.role === "lecturer"
          ? (search ? `Tiada padanan "${search}" dalam kelas anda. Carian pensyarah hanya merangkumi pelajar dalam kelas yang diajar.` : "Tiada pelajar dalam kelas anda yang perlu perhatian.")
          : "Tiada pelajar dalam senarai ini."}</Empty> : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="tbl">
                <thead><tr><th>Nama</th><th>No. matrik</th><th>Kelas</th><th>Aliran</th><th className="num">PNGS I</th><th className="num">PNGS II</th><th className="num">PNGK</th><th>Subjek lemah (&lt; B)</th><th>Sebab</th></tr></thead>
                <tbody>{attention.map((s) => (
                  <tr key={s.matric}>
                    <td><Link href={`/students/${s.matric}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-700 hover:underline">{s.name}</Link></td>
                    <td className="text-xs text-muted">{s.matric}</td><td>{s.class}</td><td>{s.aliran}</td>
                    <td className="num">{fmt.n2(s.pngs1)}</td><td className="num">{fmt.n2(s.pngs2)}</td><td className="num font-semibold">{fmt.n2(s.pngk)}</td>
                    <td className="text-xs">{s.weak ?? "—"}</td><td className="text-xs text-kred-600">{s.reason}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="-mx-5 divide-y divide-line md:hidden">
              {attention.map((s) => (
                <Link key={s.matric} href={`/students/${s.matric}?session=${encodeURIComponent(session)}`} className="block px-5 py-3 active:bg-navy-50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-navy-900">{s.name}</p>
                      <p className="text-xs text-muted">{s.class} · {s.aliran} · {s.matric}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold tabular-nums text-navy-900">{fmt.n2(s.pngs2 ?? s.pngs1)}</p>
                      <p className="text-[10px] text-muted">PNGS</p>
                    </div>
                  </div>
                  {(s.reason || s.weak) && <p className="mt-1 text-xs"><span className="text-kred-600">{s.reason}</span>{s.weak && <span className="text-muted"> · {s.weak}</span>}</p>}
                </Link>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card className="mt-6" title="Mengikut kelas" hint="Tekan kelas untuk senarai pelajar. Kelas H, F dan K mengandungi pelajar SDS dan SES Sem III/IV.">
        <div className="hidden overflow-x-auto md:block">
          <table className="tbl">
            <thead><tr><th>Kelas</th><th className="num">Pelajar</th><th className="num">PNGS</th><th className="num">PNGK</th><th className="num">% 4.00</th><th className="num">Perhatian</th><th>Ikut program</th></tr></thead>
            <tbody>{byClass.map((c) => (
              <tr key={c.class}>
                <td><Link href={listHref({ session, t: term, p: prog, aliran, class: c.class })} className="font-semibold text-navy-700 hover:underline">{c.class}</Link><Go /></td><td className="num">{c.n}</td>
                <td className="num font-semibold">{fmt.n2(c.pngs)}</td><td className="num">{fmt.n2(c.pngk)}</td><td className="num">{fmt.n1(c.pct4)}</td>
                <td className={`num ${c.risk ? "neg font-semibold" : "text-muted"}`}>{c.risk ? <Link href={listHref({ session, t: term, p: prog, aliran, class: c.class, below: risk })} className="hover:underline">{c.risk}</Link> : 0}</td>
                <td className="text-xs">
                  {Object.entries(c.mix ?? {}).sort().map(([l, m]) => (
                    <span key={l} className="mr-3 inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: PROG_COLOR[l] }} />{SHORT[l]} {m.n} · {Number(m.pngs).toFixed(2)}</span>
                  ))}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="-mx-5 divide-y divide-line md:hidden">
          {byClass.map((c) => (
            <Link key={c.class} href={listHref({ session, t: term, p: prog, aliran, class: c.class })} className="flex items-center justify-between px-5 py-2.5 active:bg-navy-50">
              <div><p className="font-semibold text-navy-900">{c.class}</p><p className="text-xs text-muted">{c.n} pelajar · {fmt.n1(c.pct4)}% 4.00{c.risk ? ` · ${c.risk} perhatian` : ""}</p></div>
              <p className="text-lg font-bold tabular-nums">{fmt.n2(c.pngs)}<Go /></p>
            </Link>
          ))}
        </div>
      </Card>

      <details className="mt-6 card">
        <summary className="cursor-pointer section-title">Jadual aliran</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Aliran</th><th>Program</th><th className="num">Pelajar</th><th className="num">PNGS I/III</th><th className="num">PNGS II/IV</th><th className="num">PNGK</th><th className="num">% 4.00</th><th className="num">Perhatian</th><th className="num">L / P</th></tr></thead>
            <tbody>{byAliran.map((a) => (
              <tr key={a.aliran}>
                <td><Link href={link({ aliran: a.aliran })} className="font-semibold text-navy-700 hover:underline">{a.aliran}</Link> <span className="text-xs text-muted">{a.jurusan}</span></td>
                <td className="text-muted">{SHORT[a.label]}</td><td className="num"><Link href={listHref({ session, t: term, aliran: a.aliran })} className="font-semibold text-navy-700 hover:underline">{a.n}</Link></td><td className="num">{fmt.n2(a.p1)}</td><td className="num">{fmt.n2(a.p2)}</td>
                <td className="num font-semibold">{fmt.n2(a.pngk)}</td><td className="num">{fmt.n1(a.pct4)}</td>
                <td className={`num ${a.risk ? "neg font-semibold" : "text-muted"}`}>{a.risk ? <Link href={listHref({ session, t: term, aliran: a.aliran, below: risk })} className="hover:underline">{a.risk}</Link> : 0}</td><td className="num text-xs text-muted">{fmt.n2(a.pl)} / {fmt.n2(a.pp)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </>
  );
}
