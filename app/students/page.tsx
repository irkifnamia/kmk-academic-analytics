import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { studentScope, unrestricted } from "@/lib/students";
import { STUDENT_SCOPE_TEXT } from "@/lib/scopeText";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { PageHeader, Card, Empty, Filters, fmt, Go, ScopeNote } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pelajar" };

type Search = { session?: string; t?: string; sis?: string; jur?: string; kelas?: string; s?: string };
const LIMIT = 100;

/** Find a student and open their profile: search by name or matric number, or narrow by sistem, jurusan and class. */
export default async function StudentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const meta = await sessionMeta(session);
  const hasT2 = meta.hasStudentT2 || meta.hasT2;
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const sis = SISTEM_ORDER.includes(sp.sis ?? "") ? sp.sis! : "";
  const jr = JURUSAN_ORDER.includes(sp.jur ?? "") ? sp.jur! : "";
  const search = (sp.s ?? "").trim().toUpperCase().slice(0, 60);
  const scope = studentScope(user, 5);

  const classes = (await q<{ class: string }>(
    `select distinct e.class from enrolment e join aliran a on a.code = e.aliran
     where e.session = $1 and e.term = $2 and ($3 = '' or a.label = $3) and ($4 = '' or a.jurusan = $4) and ${scope.sql}
     order by 1`, [session, term, sis, jr, ...scope.params])).map((r) => r.class);
  const kelas = classes.includes(sp.kelas ?? "") ? sp.kelas! : "";

  const where = `e.session = $1 and e.term = $2 and ($3 = '' or a.label = $3) and ($4 = '' or a.jurusan = $4) and ${scope.sql}
    and ($6 = '' or e.class = $6) and ($7 = '' or s.matric ilike $7 || '%' or s.name ilike '%' || $7 || '%')`;
  const args = [session, term, sis, jr, ...scope.params, kelas, search];
  const from = `from enrolment e join student s on s.matric = e.matric join aliran a on a.code = e.aliran
    left join student_term st on st.session = e.session and st.term = e.term and st.matric = e.matric`;
  const [rows, [{ n }]] = await Promise.all([
    q<{ matric: string; name: string; class: string; aliran: string; label: string; jurusan: string; gender: string | null; pngs: string | null; pngk: string | null }>(
      `select s.matric, s.name, e.class, e.aliran, a.label, a.jurusan, s.gender, st.pngs, st.pngk ${from} where ${where}
       order by e.class, s.name limit ${LIMIT}`, args),
    q<{ n: number }>(`select count(*)::int n ${from} where ${where}`, args),
  ]);

  const keep = { session, t: String(term), sis, jur: jr, kelas };
  const profile = (m: string) => `/students/${m}?session=${encodeURIComponent(session)}`;

  return (
    <>
      <PageHeader title="Profil pelajar" sub="Cari pelajar dengan nama atau no. matrik, atau tapis ikut sistem, jurusan dan kelas. Tekan nama untuk profil penuh dan PDF.">
        <Filters>
          {meta.sessions.length > 1 && <select name="session" defaultValue={session} className="input">{meta.sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">Sem I / III</option>{hasT2 && <option value="2">Sem II / IV</option>}
          </select>
          <select name="sis" defaultValue={sis} className="input"><option value="">Semua sistem</option>{SISTEM_ORDER.map((s) => <option key={s} value={s}>{SISTEM[s]}</option>)}</select>
          <select name="jur" defaultValue={jr} className="input"><option value="">Semua jurusan</option>{JURUSAN_ORDER.map((j) => <option key={j} value={j}>{jur(j)}</option>)}</select>
          <select name="kelas" defaultValue={kelas} className="input"><option value="">Semua kelas</option>{classes.map((c) => <option key={c}>{c}</option>)}</select>
          {search && <input type="hidden" name="s" value={search} />}
        </Filters>
      </PageHeader>
      {!unrestricted(user) && <ScopeNote className="mb-4">{STUDENT_SCOPE_TEXT} Dalam profil, subjek lain hanya dipaparkan bagi pelajar kelas anda.</ScopeNote>}

      <form className="mb-6 flex gap-2">
        {Object.entries(keep).filter(([, v]) => v).map(([k2, v]) => <input key={k2} type="hidden" name={k2} value={v} />)}
        <div className="relative flex-1">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input name="s" defaultValue={search} placeholder="Nama atau no. matrik" className="input pl-9" autoFocus={!search && !kelas} />
        </div>
        <button className="btn">Cari</button>
      </form>

      <Card title={search ? `Hasil carian "${search}"` : kelas ? `Kelas ${kelas}` : "Pelajar"}
        hint={`${n} pelajar${n > LIMIT ? `, ${LIMIT} pertama dipaparkan. Cari nama atau pilih kelas untuk kecilkan senarai.` : "."}`}>
        {!rows.length ? <Empty>{search ? `Tiada pelajar sepadan dengan "${search}".` : "Tiada pelajar untuk pilihan ini."}</Empty> : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="tbl">
                <thead><tr><th>Nama</th><th>No. matrik</th><th>Kelas</th><th>Aliran</th><th>Sistem</th><th className="num">PNGS</th><th className="num">PNGK</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.matric}>
                    <td><Link href={profile(r.matric)} className="font-medium text-navy-700 hover:underline">{r.name}</Link><Go /></td>
                    <td className="text-xs tabular-nums text-muted">{r.matric}</td><td>{r.class}</td>
                    <td>{r.aliran} <span className="text-xs text-muted">{jur(r.jurusan)}</span></td>
                    <td className="whitespace-nowrap text-muted">{SISTEM[r.label]}</td>
                    <td className="num font-semibold">{fmt.n2(r.pngs)}</td><td className="num">{fmt.n2(r.pngk)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="-mx-5 divide-y divide-line md:hidden">
              {rows.map((r) => (
                <Link key={r.matric} href={profile(r.matric)} className="flex items-center justify-between gap-3 px-5 py-3 active:bg-navy-50">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy-900">{r.name}</p>
                    <p className="text-xs text-muted">{r.class} · {SISTEM[r.label]} · {jur(r.jurusan)} · {r.matric}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold tabular-nums text-navy-900">{fmt.n2(r.pngs)}</p>
                    <p className="text-[10px] text-muted">PNGS</p>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </Card>
    </>
  );
}
