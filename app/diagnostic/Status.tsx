import Link from "next/link";
import { qc as q } from "@/lib/db";
import type { User } from "@/lib/session";
import { seesStaff } from "@/lib/session";
import { anyOf } from "@/lib/multi";
import RankTabs from "@/components/RankTabs";
import { Card, Stat, Empty, Go } from "@/components/ui";
import { GRADE_COLOR } from "@/components/palette";

type Lec = { code: string; name: string };
type Row = { class: string; subject: string; unit: string; n: number; done: number; mark: string | null; lec: Lec[] };
type State = "belum" | "separa" | "lengkap";
const STATE: Record<State, { label: string; cls: string }> = {
  belum: { label: "Belum", cls: "bg-red-50 text-red-700 ring-red-200" },
  separa: { label: "Separa", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  lengkap: { label: "Lengkap", cls: "bg-green-50 text-green-700 ring-green-200" },
};
const stateOf = (done: number, n: number): State => (done === 0 ? "belum" : done >= n ? "lengkap" : "separa");
const title = (u: string) => u.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/**
 * Which class × subject have their Diagnostik marks in, for one semester and test.
 * Expected = every student enrolled in a class that has a lecturer for the subject (the same list as the upload template).
 * Scope: lecturer = own classes; Ketua Unit = unit; Ketua Jabatan = units of the jabatan; others = all.
 */
export async function DiagStatus({ user, session, term, test, alCodes, subs, cls, sub, href }: {
  user: User; session: string; term: number; test: number; alCodes: string; subs: string; cls: string; sub: string;
  href: (x: Record<string, string>) => string;
}) {
  const scope = user.role === "ketua_unit" ? { sql: "sub.unit = $6", p: [user.unit ?? ""] }
    : user.role === "ketua_jabatan" ? { sql: "sub.unit in (select code from unit where jabatan = $6)", p: [user.jabatan ?? ""] }
    : user.role === "lecturer" ? { sql: "exists (select 1 from teaching t2 where t2.session = tc.session and t2.term = tc.term and t2.class = tc.class and t2.subject = tc.subject and t2.staff_id = $6)", p: [user.id] }
    : { sql: "$6::text is not null", p: [""] };
  const args = [session, term, alCodes, subs, test, ...scope.p];
  const exp = `exp as (
    select tc.session, tc.term, tc.class, tc.subject, sub.unit, e.matric
    from (select distinct session, term, class, subject from teaching where session = $1 and term = $2) tc
    join subject sub on sub.code = tc.subject and sub.counted
    join enrolment e on e.session = tc.session and e.term = tc.term and e.class = tc.class
    where ${anyOf("e.aliran", "$3")} and ${anyOf("tc.subject", "$4")} and ${scope.sql})`;
  const [rows, missing] = await Promise.all([
    q<Row>(`with ${exp}
      select x.class, x.subject, x.unit, count(*)::int n, count(d.mark)::int done, avg(d.mark) mark,
             (select coalesce(json_agg(json_build_object('code', st.code, 'name', st.name) order by st.code), '[]'::json)
                from teaching t join staff st on st.id = t.staff_id
               where t.session = $1 and t.term = $2 and t.class = x.class and t.subject = x.subject) lec
      from exp x left join diagnostic d on d.session = x.session and d.term = x.term and d.test = $5 and d.matric = x.matric and d.subject = x.subject
      group by x.class, x.subject, x.unit order by x.unit, x.subject, x.class`, args),
    q<{ matric: string; name: string; class: string; subject: string }>(`with ${exp}
      select x.matric, s.name, x.class, x.subject from exp x join student s on s.matric = x.matric
      left join diagnostic d on d.session = x.session and d.term = x.term and d.test = $5 and d.matric = x.matric and d.subject = x.subject
      where d.mark is null order by x.subject, x.class, s.name limit 501`, args),
  ]);
  if (!rows.length) return <Empty>Tiada kelas untuk pilihan ini. Senarai pensyarah × kelas sesi ini belum dimuat naik, atau tiada kelas dalam skop anda.</Empty>;

  const showLec = seesStaff(user);
  const tot = rows.reduce((a, r) => ({ n: a.n + r.n, done: a.done + r.done }), { n: 0, done: 0 });
  const count = (st: State) => rows.filter((r) => stateOf(r.done, r.n) === st).length;
  const D = `D${test}`;

  // One student list when a class × subject in scope is chosen
  const picked = cls && sub ? rows.find((r) => r.class === cls && r.subject === sub) : undefined;
  const pupils = picked ? await q<{ matric: string; name: string; mark: string | null; grade: string | null; by_user: string | null; updated_at: string | null }>(
    `select e.matric, s.name, d.mark, dg.grade, d.by_user, d.updated_at
     from enrolment e join student s on s.matric = e.matric
     left join diagnostic d on d.session = e.session and d.term = e.term and d.test = $3 and d.matric = e.matric and d.subject = $5
     left join lateral (select x.grade from diag_scale x where d.mark >= x.min_mark order by x.min_mark desc limit 1) dg on true
     where e.session = $1 and e.term = $2 and e.class = $4 and ${anyOf("e.aliran", "$6")}
     order by (d.mark is not null), s.name`, [session, term, test, cls, sub, alCodes]) : [];

  // Totals by a key (unit, subject, lecturer); a shared class counts for each of its lecturers
  const group = (key: (r: Row) => string[]) => {
    const m = new Map<string, { k: string; rows: Row[] }>();
    for (const r of rows) for (const k of key(r)) { if (!m.has(k)) m.set(k, { k, rows: [] }); m.get(k)!.rows.push(r); }
    return [...m.values()].map((g) => {
      const n = g.rows.reduce((a, r) => a + r.n, 0), done = g.rows.reduce((a, r) => a + r.done, 0);
      return { k: g.k, n, done, rows: g.rows, lengkap: g.rows.filter((r) => r.done >= r.n).length,
        separa: g.rows.filter((r) => r.done > 0 && r.done < r.n).length, belum: g.rows.filter((r) => r.done === 0).length };
    }).sort((a, b) => a.done / a.n - b.done / b.n || a.k.localeCompare(b.k));
  };
  const lecName = new Map(rows.flatMap((r) => r.lec.map((l) => [l.code, l.name] as const)));
  const order: State[] = ["belum", "separa", "lengkap"];
  const byClass = [...rows].sort((a, b) => order.indexOf(stateOf(a.done, a.n)) - order.indexOf(stateOf(b.done, b.n)) || a.subject.localeCompare(b.subject) || a.class.localeCompare(b.class));
  const link = (r: Row) => href({ class: r.class, sub: r.subject }) + "#status-pelajar";

  const GroupTable = ({ name, items, label }: { name: string; items: ReturnType<typeof group>; label?: (k: string) => React.ReactNode }) => (
    <div className="max-h-[40rem] overflow-auto">
      <table className="tbl text-sm">
        <thead className="sticky top-0 z-10 bg-white"><tr><th>{name}</th><th className="num">Kelas</th><th className="text-center">Lengkap</th><th className="text-center">Separa</th>
          <th className="text-center">Belum</th><th className="min-w-40">Markah dimasukkan</th><th>Belum lengkap</th></tr></thead>
        <tbody>{items.map((g) => (
          <tr key={g.k}>
            <td className="whitespace-nowrap font-semibold text-navy-900">{label ? label(g.k) : g.k}</td>
            <td className="num">{g.rows.length}</td>
            <td className="text-center tabular-nums text-green-700">{g.lengkap || "—"}</td>
            <td className="text-center tabular-nums text-amber-700">{g.separa || "—"}</td>
            <td className="text-center tabular-nums text-red-700">{g.belum || "—"}</td>
            <td><Bar done={g.done} n={g.n} /></td>
            <td className="text-xs">{g.rows.filter((r) => r.done < r.n).slice(0, 8).map((r, i) => (
              <span key={r.class + r.subject}>{i > 0 && ", "}<Link href={link(r)} className="text-navy-700 hover:underline">{r.class} {r.subject}</Link> <span className="text-muted">({r.done}/{r.n})</span></span>
            ))}{g.rows.filter((r) => r.done < r.n).length > 8 && <span className="text-muted"> …</span>}{g.rows.every((r) => r.done >= r.n) && <span className="text-muted">—</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Kelas × subjek" value={rows.length} sub={`${tot.n} pelajar × subjek`} />
        <Stat label="Lengkap" value={count("lengkap")} sub="semua pelajar ada markah" />
        <Stat label="Separa" value={count("separa")} sub="sebahagian ada markah" />
        <Stat label="Belum" value={count("belum")} sub="tiada markah langsung" tone={count("belum") ? "neg" : undefined} />
        <Stat className="col-span-2 lg:col-span-1" label={`Markah ${D} dimasukkan`} value={`${tot.n ? Math.floor((100 * tot.done) / tot.n) : 0}%`} sub={`${tot.done} / ${tot.n}`} />
      </div>

      <Card className="mt-6" title={`Status markah ${D}`} hint="Lengkap: semua pelajar kelas ada markah. Separa: sebahagian. Belum: tiada markah. Tekan kelas untuk senarai pelajar.">
        <RankTabs label="Pilih paparan status" cols="wrap" printPrefix="" initial="kelas" panels={[
          { id: "kelas", label: "Kelas", content: (
            <div className="max-h-[40rem] overflow-auto">
              <table className="tbl text-sm">
                <thead className="sticky top-0 z-10 bg-white"><tr><th>Kelas</th><th>Subjek</th>{showLec && <th>Pensyarah</th>}<th className="text-center">Status</th>
                  <th className="min-w-40">Markah dimasukkan</th><th className="num">Min markah</th></tr></thead>
                <tbody>{byClass.map((r) => {
                  const st = stateOf(r.done, r.n);
                  return (
                    <tr key={r.class + r.subject} className={r.class === cls && r.subject === sub ? "bg-navy-50" : ""}>
                      <td className="whitespace-nowrap"><Link href={link(r)} className="font-semibold text-navy-700 hover:underline">{r.class}</Link><Go /></td>
                      <td className="font-semibold">{r.subject}</td>
                      {showLec && <td className="whitespace-nowrap text-xs" title={r.lec.map((l) => l.name).join(", ")}>{r.lec.map((l) => l.code).join(", ") || "—"}</td>}
                      <td className="text-center"><Chip st={st} /></td>
                      <td><Bar done={r.done} n={r.n} /></td>
                      <td className="num">{r.mark === null ? "—" : `${Number(r.mark).toFixed(1)}%`}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>) },
          ...(showLec ? [{ id: "pensyarah", label: "Pensyarah", content: <GroupTable name="Pensyarah" items={group((r) => r.lec.map((l) => l.code))}
            label={(k) => <span title={lecName.get(k)}>{k}<span className="ml-2 font-normal text-muted">{lecName.get(k)}</span></span>} /> }] : []),
          { id: "subjek", label: "Subjek", content: <GroupTable name="Subjek" items={group((r) => [r.subject])} /> },
          { id: "unit", label: "Unit", content: <GroupTable name="Unit" items={group((r) => [r.unit])} label={title} /> },
          { id: "tiada", label: `Pelajar tiada markah (${tot.n - tot.done})`, content: !missing.length ? <p className="text-sm text-muted">Semua pelajar ada markah {D}.</p> : (
            <>
              {missing.length > 500 && <p className="mb-2 text-xs text-muted">500 pertama dipaparkan. Tekan kelas untuk senarai penuh kelas itu.</p>}
              <div className="max-h-[40rem] overflow-auto">
                <table className="tbl text-sm">
                  <thead className="sticky top-0 z-10 bg-white"><tr><th>#</th><th>Pelajar</th><th>No. matrik</th><th>Kelas</th><th>Subjek</th></tr></thead>
                  <tbody>{missing.slice(0, 500).map((m, i) => (
                    <tr key={m.matric + m.subject}>
                      <td className="text-xs text-muted">{i + 1}</td>
                      <td><Link href={`/students/${m.matric}?session=${encodeURIComponent(session)}`} className="text-navy-900 hover:underline">{m.name}</Link></td>
                      <td className="tabular-nums text-muted">{m.matric}</td>
                      <td><Link href={href({ class: m.class, sub: m.subject }) + "#status-pelajar"} className="text-navy-700 hover:underline">{m.class}</Link></td>
                      <td className="font-semibold">{m.subject}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>) },
        ]} />
      </Card>

      {picked && (
        <Card id="status-pelajar" className="mt-6 scroll-mt-16" title={`Pelajar · ${cls} · ${sub} · ${D}`}
          hint={`${picked.done} daripada ${picked.n} pelajar ada markah.${showLec && picked.lec.length ? ` Pensyarah: ${picked.lec.map((l) => `${l.code} ${l.name}`).join(", ")}.` : ""}`}
          action={<Link href={href({ class: "", sub: "" })} className="btn-ghost no-print py-1 text-xs">Tutup</Link>}>
          <div className="max-h-[40rem] overflow-auto">
            <table className="tbl text-sm">
              <thead className="sticky top-0 z-10 bg-white"><tr><th>#</th><th>Pelajar</th><th>No. matrik</th><th className="text-center">Status</th><th className="num">Markah</th><th className="text-center">Gred</th>
                {showLec && <th>Dimasukkan oleh</th>}</tr></thead>
              <tbody>{pupils.map((p, i) => (
                <tr key={p.matric}>
                  <td className="text-xs text-muted">{i + 1}</td>
                  <td><Link href={`/students/${p.matric}?session=${encodeURIComponent(session)}`} className="text-navy-900 hover:underline">{p.name}</Link></td>
                  <td className="tabular-nums text-muted">{p.matric}</td>
                  <td className="text-center">{p.mark === null ? <span className="text-xs font-semibold text-red-700">Kosong</span> : <span className="text-xs font-semibold text-green-700">Ada</span>}</td>
                  <td className="num">{p.mark === null ? "—" : `${Number(p.mark).toFixed(0)}%`}</td>
                  <td className="text-center"><Pill g={p.grade} /></td>
                  {showLec && <td className="whitespace-nowrap text-xs text-muted">{p.by_user ? `${p.by_user} · ${new Date(p.updated_at!).toLocaleDateString("ms-MY", { timeZone: "Asia/Kuala_Lumpur" })}` : "—"}</td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function Chip({ st }: { st: State }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${STATE[st].cls}`}>{STATE[st].label}</span>;
}

function Bar({ done, n }: { done: number; n: number }) {
  const p = n ? (100 * done) / n : 0;
  const color = done === 0 ? "#e0242b" : done >= n ? "#2f9e5b" : "#d99a00";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-line" role="img" aria-label={`${done} daripada ${n}`}>
        <div className="h-full rounded-full" style={{ width: `${Math.max(done ? 3 : 0, p)}%`, background: color }} />
      </div>
      <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted">{done}/{n}</span>
    </div>
  );
}

function Pill({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  const dark = ["A", "A-", "B+"].includes(g);
  return <span className="inline-flex min-w-7 justify-center rounded px-1 text-[11px] font-bold" style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: dark ? "#fff" : "#1a1f3d" }}>{g}</span>;
}
