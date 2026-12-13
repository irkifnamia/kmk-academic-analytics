import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { resultScope, unrestricted } from "@/lib/students";
import { PageHeader, Stat, Card, Empty, Filters, MultiSelect, ScopeNote, fmt, Go } from "@/components/ui";
import { pick, picks, pickIf, single, anyOf, named } from "@/lib/multi";
import { GradeSpread, GroupedBars } from "@/components/charts";
import { GRADE_COLOR } from "@/components/palette";
import { JURUSAN_ORDER, jur as jurName } from "@/lib/awards";

export const dynamic = "force-dynamic";
export const metadata = { title: "Diagnostik" };

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const TERM: Record<number, string> = { 1: "Sem I / III", 2: "Sem II / IV" };
type Search = { session?: string; t?: string; prog?: string | string[]; jur?: string | string[]; p?: string | string[]; sub?: string | string[]; class?: string };

// Diagnostics have no sasaran or lonjakan: those are measured from TOV to PSPM only.
type Agg = { n: number; mark: string | null; ng: string | null; pct_a: string | null; pct_pass: string | null };
const AGG = `count(*)::int n, avg(mark) mark, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
  100.0 * avg(is_pass::int) pct_pass`;

/** Diagnostik 1 and 2 of each semester: marks (%) and grades, compared with each other and with PSPM. */
export default async function DiagnosticPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions } = await sessionMeta(session);
  const terms = (await q<{ term: number }>(`select distinct term from diagnostic where session = $1 order by 1`, [session])).map((r) => r.term);
  const t = terms.includes(Number(sp.t)) ? Number(sp.t) : (terms.at(-1) ?? 1);
  // Program (SDS / SES), sistem (p: SDS-1|2 …) and jurusan all narrow the same thing, the students' aliran;
  // they become one list of aliran codes ($3), empty = everyone.
  const alirans = await q<{ code: string; label: string; jurusan: string; programme: string }>(`select code, label, jurusan, programme from aliran`, []);
  const prog = pick(sp.prog, ["SDS", "SES"]);
  const sisOpts = PROGS.filter((x) => !prog || picks(prog).includes(x.split("-")[0]));
  const p = pick(sp.p, sisOpts);
  const jurOpts = JURUSAN_ORDER.filter((j) => alirans.some((a) => a.jurusan === j));
  const jur = pick(sp.jur, jurOpts);
  const narrowed = !!(prog || p || jur);
  const alCodes = narrowed ? (alirans.filter((a) => (!prog || picks(prog).includes(a.programme)) && (!p || picks(p).includes(a.label)) && (!jur || picks(jur).includes(a.jurusan)))
    .map((a) => a.code).join(",") || "-") : "";
  // Several subjects may be chosen; the class and name lists open only when exactly one is.
  const subs = pickIf(picks(sp.sub).map((x) => x.toUpperCase()).join(","), (x) => /^[A-Z]{2}$/.test(x));
  const sub = single(subs);
  const cls = (sp.class ?? "").toUpperCase().slice(0, 12);
  const where = `session = $1 and term = $2 and ${anyOf("aliran", "$3")} and ${anyOf("subject", "$4")}`;
  const args = [session, t, alCodes, subs];
  const href = (x: Partial<Search>) => `/diagnostic?${new URLSearchParams(Object.entries({ session, t: String(t), prog, p, jur, sub: subs, class: cls, ...x })
    .filter(([, v]) => v) as [string, string][])}`;

  const [byTest, pspm, subjects, spread, bins, classes, subjOpts] = await Promise.all([
    q<Agg & { test: number }>(`select test, ${AGG} from v_diag where ${where} and ($5 = '' or class = $5) group by test order by test`, [...args, cls]),
    q<{ ng: string | null; n: number; counts: Record<string, number> | null }>(
      `select avg(ng) ng, count(*)::int n, (select jsonb_object_agg(grade, c) from (select grade, count(*) c from v_result
         where ${where} and ($5 = '' or class = $5) group by grade) g) counts
       from v_result where ${where} and ($5 = '' or class = $5)`, [...args, cls]),
    q<{ subject: string; aliran_label: string; n1: number; n2: number; m1: string | null; m2: string | null; g1: string | null; g2: string | null; pass2: string | null; pspm: string | null }>(
      `select d.subject, d.aliran_label,
              count(*) filter (where test = 1)::int n1, count(*) filter (where test = 2)::int n2,
              avg(mark) filter (where test = 1) m1, avg(mark) filter (where test = 2) m2,
              avg(ng) filter (where test = 1) g1, avg(ng) filter (where test = 2) g2,
              100.0 * avg(is_pass::int) filter (where test = 2) pass2,
              (select avg(r.ng) from v_result r where r.session = d.session and r.term = d.term and r.subject = d.subject and r.aliran_label = d.aliran_label) pspm
       from v_diag d where ${where} group by d.session, d.term, d.subject, d.aliran_label order by d.aliran_label, d.subject`, args),
    q<{ test: number; grade: string; c: number }>(`select test, grade, count(*)::int c from v_diag where ${where} and ($5 = '' or class = $5) group by 1, 2`, [...args, cls]),
    q<{ test: number; bin: number; c: number }>(
      `select test, least(9, floor(mark / 10))::int bin, count(*)::int c from v_diag where ${where} and ($5 = '' or class = $5) group by 1, 2`, [...args, cls]),
    sub ? q<{ class: string; aliran_label: string; n: number; m1: string | null; m2: string | null; pass2: string | null; pspm: string | null }>(
      `select d.class, d.aliran_label, count(distinct matric)::int n,
              avg(mark) filter (where test = 1) m1, avg(mark) filter (where test = 2) m2,
              100.0 * avg(is_pass::int) filter (where test = 2) pass2,
              (select avg(r.ng) from v_result r where r.session = d.session and r.term = d.term and r.subject = d.subject and r.class = d.class and r.aliran_label = d.aliran_label) pspm
       from v_diag d where ${where} group by d.session, d.term, d.subject, d.class, d.aliran_label order by d.class, d.aliran_label`, args) : Promise.resolve([]),
    q<{ subject: string }>(`select distinct subject from v_diag where session = $1 and term = $2 order by 1`, [session, t]),
  ]);

  // Name list: subject + class chosen; only results this user may see (own subject: every class; other subjects: own students)
  const scope = resultScope(user, 6, { session: "d.session", matric: "d.matric", subject: "d.subject" });
  const names = sub && cls ? await q<{
    matric: string; name: string; aliran_label: string; tov: string | null; etr: string | null;
    m1: string | null; g1: string | null; m2: string | null; g2: string | null; pspm: string | null;
  }>(
    `select d.matric, max(d.student_name) name, max(d.aliran_label) aliran_label, max(d.tov_grade) tov, max(d.etr_grade) etr,
            max(d.mark) filter (where test = 1) m1, max(d.grade) filter (where test = 1) g1,
            max(d.mark) filter (where test = 2) m2, max(d.grade) filter (where test = 2) g2,
            (select r.grade from v_result r where r.session = $1 and r.term = $2 and r.matric = d.matric and r.subject = $4) pspm
     from v_diag d join enrolment e on e.session = d.session and e.term = d.term and e.matric = d.matric
     where d.session = $1 and d.term = $2 and ${anyOf("d.aliran", "$3")} and d.subject = $4 and d.class = $5 and ${scope.sql}
     group by d.matric order by max(d.student_name)`, [...args, cls, ...scope.params]) : [];
  const classTotal = sub && cls ? (classes.find((c) => c.class === cls)?.n ?? 0) : 0;

  const d1 = byTest.find((x) => x.test === 1), d2 = byTest.find((x) => x.test === 2);
  const counts = (test: number) => Object.fromEntries(spread.filter((s) => s.test === test).map((s) => [s.grade, s.c]));
  const pair = (k: keyof Agg, f: (v: unknown) => string) => (
    <span className="flex flex-wrap items-baseline gap-x-1.5 text-xl tabular-nums sm:text-2xl"><span>{d1 ? f(d1[k]) : "—"}</span><span className="text-sm text-muted">→</span><span>{d2 ? f(d2[k]) : "—"}</span></span>
  );
  const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${fmt.n0(v)}%`);
  const title = [subs && `Subjek ${named(subs)}`, prog && named(prog), p && named(p, (x) => SHORT[x]), jur && named(jur, jurName), cls && `Kelas ${cls}`].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader title="Diagnostik" sub={<>Ujian Diagnostik 1 dan 2 bagi {TERM[t]}: markah (%), gred, dan perbandingan dengan PSPM.{title && <> Pilihan: <b>{title}</b>.</>}</>}>
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <input type="hidden" name="t" value={t} />
          <MultiSelect name="prog" value={prog} all="Semua program" label="Program" options={["SDS", "SES"].map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="p" value={p} all="Semua sistem" label="Sistem" options={sisOpts.map((x) => ({ value: x, label: SHORT[x] }))} />
          <MultiSelect name="jur" value={jur} all="Semua jurusan" label="Jurusan" options={jurOpts.map((x) => ({ value: x, label: jurName(x) }))} />
          <MultiSelect name="sub" value={subs} all="Semua subjek" label="Subjek" options={subjOpts.map((s) => ({ value: s.subject, label: s.subject }))} />
        </Filters>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm sm:inline-grid">
        {[1, 2].map((x) => terms.includes(x) ? (
          <Link key={x} href={href({ t: String(x), class: "" })} scroll={false}
            className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-center font-medium ${x === t ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{TERM[x]}</Link>
        ) : <span key={x} className="rounded-lg px-4 py-1.5 text-center font-medium text-muted/40">{TERM[x]}</span>)}
      </div>

      {!byTest.length ? (
        <Empty>Tiada markah diagnostik untuk pilihan ini. Markah dimuat naik oleh pensyarah atau Ketua Unit di halaman Muat naik diagnostik.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Pelajar (D1 → D2)" value={pair("n", (v) => String(v))} />
            <Stat label="Min markah" value={pair("mark", (v) => (v === null ? "—" : `${Number(v).toFixed(1)}%`))} sub="purata markah peratus" />
            <Stat label="Lulus (C ke atas)" value={pair("pct_pass", pct)} sub={`Gred A ${pct(d1?.pct_a)} → ${pct(d2?.pct_a)}`} />
            <Stat label="Min NG" value={pair("ng", (v) => fmt.n2(v))} sub={pspm[0]?.n ? `PSPM: min NG ${fmt.n2(pspm[0].ng)}` : "PSPM belum ada"} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Taburan gred: D1, D2 dan PSPM" hint="Peratus pelajar mengikut gred. Gred diagnostik dikira daripada markah (A 80–100 … F 0–34).">
              <GradeSpread rows={[
                { label: "Diagnostik 1", total: d1?.n ?? 0, counts: counts(1) },
                { label: "Diagnostik 2", total: d2?.n ?? 0, counts: counts(2) },
                ...(pspm[0]?.n ? [{ label: "PSPM", total: pspm[0].n, counts: pspm[0].counts ?? {} }] : []),
              ]} />
            </Card>
            <Card title="Taburan markah" hint="Bilangan pelajar mengikut julat markah (%).">
              <GroupedBars int domain={[0, Math.max(1, ...bins.map((b) => b.c))]}
                series={[{ key: "d1", label: "Diagnostik 1", color: "#9aa0bb" }, { key: "d2", label: "Diagnostik 2", color: "#3b47b0" }]}
                rows={Array.from({ length: 10 }, (_, i) => ({
                  label: i === 9 ? "90+" : `${i * 10}`,
                  d1: bins.find((b) => b.test === 1 && b.bin === i)?.c ?? 0,
                  d2: bins.find((b) => b.test === 2 && b.bin === i)?.c ?? 0,
                }))} />
            </Card>
          </div>

          {!sub ? (
            <Card className="mt-6" title="Mengikut subjek" hint="Min markah dan min NG bagi D1, D2 dan PSPM. Tekan subjek untuk butiran kelas.">
              <div className="hidden overflow-x-auto md:block">
                <table className="tbl text-sm">
                  <thead><tr><th>Subjek</th><th>Program</th><th className="num">Pelajar</th><th className="num">D1 %</th><th className="num">D2 %</th><th className="num">D1 → D2</th>
                    <th className="num">NG D1</th><th className="num">NG D2</th><th className="num">NG PSPM</th><th className="num">Lulus D2</th></tr></thead>
                  <tbody>
                    {subjects.map((s) => {
                      const dm = s.m1 !== null && s.m2 !== null ? Number(s.m2) - Number(s.m1) : null;
                      return (
                        <tr key={s.subject + s.aliran_label}>
                          <td><Link href={href({ sub: s.subject, p: s.aliran_label })} className="font-semibold text-navy-700 hover:underline">{s.subject}</Link><Go /></td>
                          <td className="text-muted">{SHORT[s.aliran_label]}</td><td className="num">{Math.max(s.n1, s.n2)}</td>
                          <td className="num">{fmt.n1(s.m1)}</td><td className="num font-semibold">{fmt.n1(s.m2)}</td>
                          <td className={`num ${dm === null ? "" : dm > 0.5 ? "pos" : dm < -0.5 ? "neg" : ""}`}>{dm === null ? "—" : `${dm >= 0 ? "+" : "−"}${Math.abs(dm).toFixed(1)}`}</td>
                          <td className="num">{fmt.n2(s.g1)}</td><td className="num">{fmt.n2(s.g2)}</td><td className="num text-muted">{fmt.n2(s.pspm)}</td>
                          <td className="num">{s.pass2 === null ? "—" : `${fmt.n0(s.pass2)}%`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="-mx-5 divide-y divide-line md:hidden">
                {subjects.map((s) => (
                  <Link key={s.subject + s.aliran_label} href={href({ sub: s.subject, p: s.aliran_label })} className="block px-5 py-3 active:bg-navy-50">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-navy-900">{s.subject} <span className="chip ml-1 bg-navy-50 px-2 py-0.5 text-[11px] text-navy-800">{SHORT[s.aliran_label]}</span></p>
                      <p className="text-xs text-muted">{Math.max(s.n1, s.n2)} pelajar<Go /></p>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                      {([["D1", `${fmt.n1(s.m1)}%`], ["D2", `${fmt.n1(s.m2)}%`], ["NG D2", fmt.n2(s.g2)], ["NG PSPM", fmt.n2(s.pspm)]] as const).map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-paper py-1.5"><p className="text-[10px] text-muted">{k}</p><p className="text-sm font-bold tabular-nums text-navy-900">{v}</p></div>
                      ))}
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="mt-6" title={`Kelas · ${sub}`} hint="Tekan kelas untuk senarai pelajar dengan markah D1, D2 dan gred PSPM.">
              <div className="mb-3 text-sm"><Link href={href({ sub: "", class: "" })} className="text-navy-700 hover:underline">← Semua subjek</Link></div>
              <div className="overflow-x-auto">
                <table className="tbl text-sm">
                  <thead><tr><th>Kelas</th><th>Program</th><th className="num">Pelajar</th><th className="num">D1 %</th><th className="num">D2 %</th>
                    <th className="num">Lulus D2</th><th className="num">NG PSPM</th></tr></thead>
                  <tbody>
                    {classes.map((c) => (
                      <tr key={c.class + c.aliran_label} className={c.class === cls ? "bg-navy-50" : ""}>
                        <td><Link href={href({ class: c.class, p: c.aliran_label })} className="font-semibold text-navy-700 hover:underline">{c.class}</Link><Go /></td>
                        <td className="text-muted">{SHORT[c.aliran_label]}</td><td className="num">{c.n}</td>
                        <td className="num">{fmt.n1(c.m1)}</td><td className="num font-semibold">{fmt.n1(c.m2)}</td>
                        <td className="num">{c.pass2 === null ? "—" : `${fmt.n0(c.pass2)}%`}</td>
                        <td className="num text-muted">{fmt.n2(c.pspm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {sub && cls && (
            <Card className="mt-6" title={`Pelajar · ${cls} · ${sub}`} hint="Markah (%) dan gred diagnostik, dengan TOV, sasaran dan gred PSPM.">
              {!unrestricted(user) && names.length < classTotal && (
                <ScopeNote className="mb-3">{names.length ? `Nama dipaparkan untuk ${names.length} pelajar anda sahaja.` : `Subjek ini bukan subjek anda dan kelas ${cls} bukan kelas anda, jadi nama pelajar tidak dipaparkan.`}</ScopeNote>
              )}
              {names.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="tbl text-sm">
                    <thead><tr><th>#</th><th>Pelajar</th><th className="text-center">TOV</th><th className="text-center">Sasaran</th>
                      <th className="num">D1</th><th className="num">D2</th><th className="text-center">PSPM</th></tr></thead>
                    <tbody>
                      {names.map((r, i) => (
                        <tr key={r.matric}>
                          <td className="text-xs text-muted">{i + 1}</td>
                          <td><Link href={`/students/${r.matric}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-900 hover:underline">{r.name}</Link></td>
                          <td className="text-center text-xs">{r.tov ?? "—"}</td><td className="text-center text-xs font-semibold">{r.etr ?? "—"}</td>
                          {[[r.m1, r.g1], [r.m2, r.g2]].map(([m, g], k) => (
                            <td key={k} className="num whitespace-nowrap">{m === null ? "—" : <>{Number(m).toFixed(0)}% <Pill g={g} /></>}</td>
                          ))}
                          <td className="text-center"><Pill g={r.pspm} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </>
  );
}

function Pill({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  const dark = ["A", "A-", "B+"].includes(g);
  return <span className="inline-flex min-w-7 justify-center rounded px-1 text-[11px] font-bold" style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: dark ? "#fff" : "#1a1f3d" }}>{g}</span>;
}
