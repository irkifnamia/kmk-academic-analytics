import Link from "next/link";
import { requireUser, pageSession } from "@/lib/session";
import { q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { unrestricted } from "@/lib/students";
import { SISTEM } from "@/lib/awards";
import { PageHeader, Card, Empty, Filters, Go } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelas" };

/**
 * Kelas: which class a student is in, and who teaches each class × subject, for Sem I and Sem II side by side.
 * No results are shown, so every user sees every class. The Perubahan view lists class changes between semesters
 * (read from enrolment and teaching) and within a semester (class_log, written by uploads and corrections).
 */
type Search = { session?: string; s?: string; k?: string; v?: string };
type Stu = { matric: string; name: string; c1: string | null; c2: string | null; label: string | null; aliran: string | null };
type Log = { id: string; term: number; kind: string; matric: string | null; name: string | null; class: string; subject: string | null; old_value: string | null; new_value: string | null; changed_at: string; source: string | null };

const T = { 1: "Sem I / III", 2: "Sem II / IV" } as const;
const LIMIT = 60;

export default async function KelasPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions } = await sessionMeta(session);
  const view = sp.v === "perubahan" ? "perubahan" : "kelas";
  const search = (sp.s ?? "").trim().toUpperCase().slice(0, 60);
  const canProfile = unrestricted(user);

  const [[has], staffRows] = await Promise.all([
    q<{ e2: boolean; t2: boolean }>(
      `select exists (select 1 from enrolment where session = $1 and term = 2) e2,
              exists (select 1 from teaching where session = $1 and term = 2) t2`, [session]),
    q<{ code: string; name: string }>(`select distinct s.code, s.name from teaching t join staff s on s.id = t.staff_id where t.session = $1`, [session]),
  ]);
  const staffName = new Map(staffRows.map((r) => [r.code, r.name]));

  // An exact class code in the search box opens that class
  const classExists = async (c: string) =>
    !!c && (await q<{ x: number }>(`select 1 x from enrolment where session = $1 and class = $2 union select 1 from teaching where session = $1 and class = $2 limit 1`, [session, c])).length > 0;
  const k = (sp.k ?? "").trim().toUpperCase() || ((await classExists(search)) ? search : "");

  const href = (x: Partial<Search>) => {
    const p = new URLSearchParams({ session, ...(view === "perubahan" ? { v: "perubahan" } : {}) });
    for (const [key, val] of Object.entries(x)) { if (val) p.set(key, val); else p.delete(key); }
    return `/kelas?${p}`;
  };
  const kelasLink = (c: string | null) => c
    ? <Link href={href({ k: c, s: "", v: "" })} className="font-medium text-navy-700 hover:underline">{c}</Link>
    : <span className="text-muted">—</span>;
  const studentName = (m: string, n: string) => canProfile
    ? <><Link href={`/students/${m}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-700 hover:underline">{n}</Link><Go /></>
    : <span className="font-medium text-navy-900">{n}</span>;
  const staffList = (codes: string | null) => codes
    ? <span>{codes.split(", ").map((c, i) => <span key={c}>{i > 0 && ", "}<span className="font-medium" title={staffName.get(c)}>{c}</span> <span className="text-xs text-muted">{staffName.get(c)}</span></span>)}</span>
    : <span className="text-muted">—</span>;
  const moved = (a: string | null, b: string | null) => !!a && !!b && a !== b;
  const Changed = () => <span className="chip ml-1.5 bg-amber-50 text-[11px] text-amber-800 ring-1 ring-amber-200">bertukar</span>;
  const sem2Note = !has.e2 && !has.t2 ? <p className="mt-3 text-xs text-muted">Senarai Sem II / IV belum dimuat naik untuk sesi ini.</p> : null;

  const header = (
    <>
      <PageHeader title="Kelas" sub="Kelas setiap pelajar dan pensyarah setiap subjek bagi Sem I dan Sem II, termasuk rekod pertukaran kelas. Tiada keputusan dipaparkan, jadi semua pengguna boleh melihat halaman ini.">
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          {view === "perubahan" && <input type="hidden" name="v" value="perubahan" />}
        </Filters>
      </PageHeader>
      <div className="mb-4 flex">
        <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm" aria-label="Paparan">
          {(["kelas", "perubahan"] as const).map((x) => (
            <Link key={x} href={`/kelas?session=${encodeURIComponent(session)}${x === "perubahan" ? "&v=perubahan" : ""}`} scroll={false}
              className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-center font-medium ${view === x ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>
              {x === "kelas" ? "Cari kelas" : "Perubahan kelas"}</Link>
          ))}
        </div>
      </div>
    </>
  );

  if (view === "perubahan") {
    const [stuMoves, teachMoves, logs] = await Promise.all([
      q<Stu>(`select s.matric, s.name, e1.class c1, e2.class c2, a.label, e1.aliran
              from enrolment e1 join enrolment e2 on e2.session = e1.session and e2.term = 2 and e2.matric = e1.matric
              join student s on s.matric = e1.matric join aliran a on a.code = e1.aliran
              where e1.session = $1 and e1.term = 1 and e1.class <> e2.class order by e1.class, s.name`, [session]),
      q<{ class: string; subject: string; l1: string; l2: string }>(
        `with t as (select t.term, t.class, t.subject, string_agg(s.code, ', ' order by s.code) staff
                    from teaching t join staff s on s.id = t.staff_id where t.session = $1 group by 1, 2, 3)
         select a.class, a.subject, a.staff l1, b.staff l2 from t a join t b on b.term = 2 and b.class = a.class and b.subject = a.subject
         where a.term = 1 and a.staff <> b.staff order by a.class, a.subject`, [session]),
      q<Log>(`select l.id::text, l.term, l.kind, l.matric, s.name, l.class, l.subject, l.old_value, l.new_value,
                     to_char(l.changed_at at time zone 'Asia/Kuala_Lumpur', 'DD/MM/YYYY HH24:MI') changed_at, l.source
              from class_log l left join student s on s.matric = l.matric
              where l.session = $1 order by l.changed_at desc, l.id desc limit 500`, [session]),
    ]);
    return (
      <>
        {header}
        <div className="space-y-6">
          <Card title="Pelajar bertukar kelas antara semester" hint={`${stuMoves.length} pelajar. Kelas Sem I berbeza daripada kelas Sem II.`}>
            {!stuMoves.length ? <Empty>{has.e2 ? "Tiada pelajar bertukar kelas antara Sem I dan Sem II." : "Senarai pelajar Sem II / IV belum dimuat naik."}</Empty> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Nama</th><th>No. matrik</th><th>Sistem</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{stuMoves.map((r) => (
                    <tr key={r.matric}><td>{studentName(r.matric, r.name)}</td><td className="text-xs tabular-nums text-muted">{r.matric}</td>
                      <td className="whitespace-nowrap text-muted">{r.label ? SISTEM[r.label] ?? r.label : ""}</td>
                      <td>{kelasLink(r.c1)}</td><td>{kelasLink(r.c2)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Pensyarah bertukar antara semester" hint={`${teachMoves.length} kelas × subjek. Pensyarah Sem I berbeza daripada pensyarah Sem II.`}>
            {!teachMoves.length ? <Empty>{has.t2 ? "Tiada pertukaran pensyarah antara Sem I dan Sem II." : "Senarai pensyarah × kelas Sem II / IV belum dimuat naik."}</Empty> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Kelas</th><th>Subjek</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{teachMoves.map((r) => (
                    <tr key={r.class + r.subject}><td>{kelasLink(r.class)}</td><td className="font-medium">{r.subject}</td>
                      <td>{staffList(r.l1)}</td><td>{staffList(r.l2)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Pindaan dalam semester" hint="Kelas pelajar atau pensyarah kelas yang diubah selepas senarai asal dimuat naik, dengan tarikh dan sumber.">
            {!logs.length ? <Empty>Belum ada pindaan direkodkan untuk sesi ini.</Empty> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Tarikh</th><th>Semester</th><th>Pelajar / kelas × subjek</th><th>Dari</th><th>Kepada</th><th>Sumber</th></tr></thead>
                  <tbody>{logs.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap text-xs tabular-nums text-muted">{r.changed_at}</td>
                      <td className="whitespace-nowrap">{T[r.term as 1 | 2]}</td>
                      {r.kind === "pelajar"
                        ? <><td>{r.matric && r.name ? studentName(r.matric, r.name) : r.matric} <span className="text-xs text-muted">{r.matric}</span></td>
                            <td>{kelasLink(r.old_value)}</td><td>{kelasLink(r.new_value)}</td></>
                        : <><td>{kelasLink(r.class)} <span className="font-medium">{r.subject}</span></td>
                            <td>{staffList(r.old_value)}</td><td>{staffList(r.new_value)}</td></>}
                      <td className="text-xs text-muted">{r.source ?? "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </>
    );
  }

  const searchBox = (
    <form className="mb-6 flex gap-2">
      <input type="hidden" name="session" value={session} />
      <div className="relative flex-1">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input name="s" defaultValue={search || k} placeholder="Kelas, nama atau no. matrik pelajar, kod atau nama pensyarah, atau subjek" className="input pl-9" />
      </div>
      <button className="btn">Cari</button>
    </form>
  );

  // One class: its lecturers and students, Sem I beside Sem II
  if (k) {
    const [teach, studs, logs] = await Promise.all([
      q<{ subject: string; l1: string | null; l2: string | null }>(
        `select t.subject, string_agg(s.code, ', ' order by s.code) filter (where t.term = 1) l1,
                string_agg(s.code, ', ' order by s.code) filter (where t.term = 2) l2
         from teaching t join staff s on s.id = t.staff_id where t.session = $1 and t.class = $2 group by 1 order by 1`, [session, k]),
      q<Stu>(`select s.matric, s.name, e1.class c1, e2.class c2, a.label, coalesce(e1.aliran, e2.aliran) aliran
              from (select distinct matric from enrolment where session = $1 and class = $2) m
              join student s on s.matric = m.matric
              left join enrolment e1 on e1.session = $1 and e1.term = 1 and e1.matric = m.matric
              left join enrolment e2 on e2.session = $1 and e2.term = 2 and e2.matric = m.matric
              left join aliran a on a.code = coalesce(e1.aliran, e2.aliran)
              order by s.name`, [session, k]),
      q<{ n: number }>(`select count(*)::int n from class_log where session = $1 and (class = $2 or old_value = $2)`, [session, k]),
    ]);
    const n1 = studs.filter((r) => r.c1 === k).length, n2 = studs.filter((r) => r.c2 === k).length;
    const out = studs.filter((r) => r.c1 === k && moved(r.c1, r.c2)).length, inn = studs.filter((r) => r.c2 === k && moved(r.c1, r.c2)).length;
    return (
      <>
        {header}
        {searchBox}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Link href={href({ k: "", s: "" })} className="text-sm text-navy-700 hover:underline">← Semua kelas</Link>
          <h2 className="text-xl font-bold text-navy-900">Kelas {k}</h2>
          {studs[0]?.label && <span className="text-sm text-muted">{SISTEM[studs[0].label] ?? studs[0].label}</span>}
        </div>
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="stat"><p className="stat-label">Pelajar {T[1]}</p><p className="stat-value">{n1}</p></div>
          <div className="stat"><p className="stat-label">Pelajar {T[2]}</p><p className="stat-value">{has.e2 ? n2 : "—"}</p></div>
          <div className="stat"><p className="stat-label">Keluar ke kelas lain</p><p className="stat-value">{out}</p><p className="stat-sub">selepas Sem I</p></div>
          <div className="stat"><p className="stat-label">Masuk dari kelas lain</p><p className="stat-value">{inn}</p><p className="stat-sub">untuk Sem II</p></div>
        </div>
        <div className="space-y-6">
          <Card title="Pensyarah" hint="Pensyarah setiap subjek kelas ini.">
            {!teach.length ? <Empty>Tiada pensyarah direkodkan untuk kelas ini.</Empty> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Subjek</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{teach.map((r) => (
                    <tr key={r.subject}><td className="font-medium">{r.subject}</td><td>{staffList(r.l1)}</td>
                      <td>{staffList(r.l2)}{moved(r.l1, r.l2) && <Changed />}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {sem2Note}
          </Card>
          <Card title="Pelajar" hint={`${studs.length} pelajar pernah dalam kelas ini sesi ${session}.${logs[0].n ? ` ${logs[0].n} pindaan direkodkan (lihat Perubahan kelas).` : ""}`}>
            {!studs.length ? <Empty>Tiada pelajar dalam kelas ini.</Empty> : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Nama</th><th>No. matrik</th><th>Aliran</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{studs.map((r) => (
                    <tr key={r.matric}>
                      <td>{studentName(r.matric, r.name)}</td><td className="text-xs tabular-nums text-muted">{r.matric}</td>
                      <td className="text-muted">{r.aliran}</td>
                      <td>{r.c1 === k ? r.c1 : kelasLink(r.c1)}</td>
                      <td>{r.c2 === k ? r.c2 : kelasLink(r.c2)}{moved(r.c1, r.c2) && <Changed />}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </>
    );
  }

  // Search: students, lecturers and subjects
  if (search) {
    const like = `%${search}%`;
    const [studs, staff, subj] = await Promise.all([
      q<Stu>(`select s.matric, s.name, e1.class c1, e2.class c2, a.label, coalesce(e1.aliran, e2.aliran) aliran
              from student s
              left join enrolment e1 on e1.session = $1 and e1.term = 1 and e1.matric = s.matric
              left join enrolment e2 on e2.session = $1 and e2.term = 2 and e2.matric = s.matric
              left join aliran a on a.code = coalesce(e1.aliran, e2.aliran)
              where (e1.matric is not null or e2.matric is not null) and (s.matric ilike $2 || '%' or s.name ilike $3)
              order by s.name limit ${LIMIT}`, [session, search, like]),
      q<{ code: string; name: string; unit: string | null; t1: string | null; t2: string | null }>(
        `select s.code, s.name, s.unit,
                string_agg(t.subject || ' ' || t.class, ', ' order by t.subject, t.class) filter (where t.term = 1) t1,
                string_agg(t.subject || ' ' || t.class, ', ' order by t.subject, t.class) filter (where t.term = 2) t2
         from staff s join teaching t on t.staff_id = s.id and t.session = $1
         where upper(s.code) = $2 or s.name ilike $3 group by s.code, s.name, s.unit order by s.name limit ${LIMIT}`, [session, search, like]),
      q<{ class: string; l1: string | null; l2: string | null }>(
        `select t.class, string_agg(s.code, ', ' order by s.code) filter (where t.term = 1) l1,
                string_agg(s.code, ', ' order by s.code) filter (where t.term = 2) l2
         from teaching t join staff s on s.id = t.staff_id where t.session = $1 and upper(t.subject) = $2 group by 1 order by 1`, [session, search]),
    ]);
    const classChips = (list: string | null) => list
      ? <span className="flex flex-wrap gap-1">{list.split(", ").map((x) => { const [sb, c] = x.split(" "); return (
          <Link key={x} href={href({ k: c, s: "" })} className="chip bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50">{sb} {c}</Link>); })}</span>
      : <span className="text-muted">—</span>;
    const none = !studs.length && !staff.length && !subj.length;
    return (
      <>
        {header}
        {searchBox}
        <div className="space-y-6">
          {none && <Card><Empty>Tiada kelas, pelajar, pensyarah atau subjek sepadan dengan &quot;{search}&quot; dalam sesi {session}.</Empty></Card>}
          {studs.length > 0 && (
            <Card title="Pelajar" hint={`${studs.length}${studs.length === LIMIT ? `+ (${LIMIT} pertama)` : ""} pelajar sepadan.`}>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Nama</th><th>No. matrik</th><th>Sistem</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{studs.map((r) => (
                    <tr key={r.matric}><td>{studentName(r.matric, r.name)}</td><td className="text-xs tabular-nums text-muted">{r.matric}</td>
                      <td className="whitespace-nowrap text-muted">{r.label ? SISTEM[r.label] ?? r.label : ""}</td>
                      <td>{kelasLink(r.c1)}</td><td>{kelasLink(r.c2)}{moved(r.c1, r.c2) && <Changed />}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          )}
          {staff.length > 0 && (
            <Card title="Pensyarah" hint="Subjek dan kelas yang diajar. Tekan kelas untuk senarainya.">
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Pensyarah</th><th>Unit</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{staff.map((r) => (
                    <tr key={r.code}><td><span className="font-medium text-navy-900">{r.name}</span> <span className="text-xs text-muted">{r.code}</span></td>
                      <td className="text-muted">{r.unit ?? ""}</td><td>{classChips(r.t1)}</td><td>{classChips(r.t2)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          )}
          {subj.length > 0 && (
            <Card title={`Subjek ${search}`} hint={`${subj.length} kelas. Pensyarah bagi setiap kelas.`}>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Kelas</th><th>{T[1]}</th><th>{T[2]}</th></tr></thead>
                  <tbody>{subj.map((r) => (
                    <tr key={r.class}><td>{kelasLink(r.class)}</td><td>{staffList(r.l1)}</td>
                      <td>{staffList(r.l2)}{moved(r.l1, r.l2) && <Changed />}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </>
    );
  }

  // Every class, with how many students each semester
  const classes = await q<{ class: string; label: string | null; n1: number; n2: number; out: number; inn: number; subj: number }>(
    `with e as (select e1.matric, e1.class c1, e2.class c2, e1.aliran from enrolment e1
                left join enrolment e2 on e2.session = e1.session and e2.term = 2 and e2.matric = e1.matric
                where e1.session = $1 and e1.term = 1
                union all
                select e2.matric, null, e2.class, e2.aliran from enrolment e2
                where e2.session = $1 and e2.term = 2 and not exists (select 1 from enrolment x where x.session = $1 and x.term = 1 and x.matric = e2.matric)),
          k as (select c1 class from e where c1 is not null union select c2 from e where c2 is not null
                union select class from teaching where session = $1)
     select k.class,
            (select min(a.label) from e join aliran a on a.code = e.aliran where e.c1 = k.class or e.c2 = k.class) label,
            (select count(*) from e where e.c1 = k.class)::int n1,
            (select count(*) from e where e.c2 = k.class)::int n2,
            (select count(*) from e where e.c1 = k.class and e.c2 is not null and e.c2 <> k.class)::int out,
            (select count(*) from e where e.c2 = k.class and e.c1 is not null and e.c1 <> k.class)::int inn,
            (select count(distinct subject) from teaching t where t.session = $1 and t.class = k.class)::int subj
     from k order by k.class`, [session]);
  return (
    <>
      {header}
      {searchBox}
      <Card title="Semua kelas" hint={`${classes.length} kelas. Tekan kelas untuk pelajar dan pensyarahnya.`}>
        {!classes.length ? <Empty>Tiada kelas untuk sesi ini.</Empty> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Kelas</th><th>Sistem</th><th className="num">Pelajar {T[1]}</th><th className="num">Pelajar {T[2]}</th><th className="num">Keluar</th><th className="num">Masuk</th><th className="num">Subjek</th></tr></thead>
              <tbody>{classes.map((r) => (
                <tr key={r.class}>
                  <td>{kelasLink(r.class)}</td>
                  <td className="whitespace-nowrap text-muted">{r.label ? SISTEM[r.label] ?? r.label : ""}</td>
                  <td className="num">{r.n1}</td><td className="num">{has.e2 ? r.n2 : "—"}</td>
                  <td className="num">{r.out || <span className="text-muted">0</span>}</td><td className="num">{r.inn || <span className="text-muted">0</span>}</td>
                  <td className="num">{r.subj}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {sem2Note}
      </Card>
    </>
  );
}
