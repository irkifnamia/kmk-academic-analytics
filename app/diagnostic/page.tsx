import Link from "next/link";
import { requireUser, pageSession } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { resultScope, unrestricted } from "@/lib/students";
import { PageHeader, Stat, Card, Empty, Filters, MultiSelect, ScopeNote, fmt, Go } from "@/components/ui";
import { pick, picks, pickIf, single, anyOf, named } from "@/lib/multi";
import { GradeSpread, GroupedBars } from "@/components/charts";
import { GRADE_COLOR } from "@/components/palette";
import { JURUSAN_ORDER, jur as jurName } from "@/lib/awards";
import { GradeStatus } from "@/components/GradeStatus";

export const dynamic = "force-dynamic";
export const metadata = { title: "Diagnostik" };

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const TERM: Record<number, string> = { 1: "Sem I / III", 2: "Sem II / IV" };
type Search = { session?: string; t?: string; prog?: string | string[]; jur?: string | string[]; p?: string | string[]; sub?: string | string[]; class?: string; v?: string; d?: string };
const TEST_COLOR = ["#9aa0bb", "#3b47b0", "#c99000"];

// Diagnostics have no sasaran or lonjakan: those are measured from TOV to PSPM only.
type Agg = { n: number; mark: string | null; ng: string | null; pct_a: string | null; pct_pass: string | null };
/** One column per test: e.g. PER_TEST("avg(mark)", "m") → m1, m2, m3 */
const PER_TEST = (expr: string, pre: string) => [1, 2, 3].map((k) => expr.replace(/\((.*)\)$/, `($1) filter (where test = ${k})`) + ` ${pre}${k}`).join(", ");
const AGG = `count(*)::int n, avg(mark) mark, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
  100.0 * avg(is_pass::int) pct_pass`;

/** Diagnostik 1, 2 and 3 of each semester: marks (%) and grades, compared with each other and with PSPM. */
export default async function DiagnosticPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions } = await sessionMeta(session);
  // Two views: the marks (analisis) and which classes have their marks in (status)
  const view = sp.v === "status" ? "status" : "analisis";
  // Who has the Muat naik diagnostik page (same as the menu): admin, Ketua Unit, and lecturers with a unit
  const canUpload = user.role === "admin" || user.role === "ketua_unit" || (user.role === "lecturer" && (!!user.unit || !user.committees?.length));
  const terms = (await q<{ term: number }>(view === "status"
    ? `select term from teaching where session = $1 union select term from diagnostic where session = $1 order by 1`
    : `select distinct term from diagnostic where session = $1 order by 1`, [session])).map((r) => r.term);
  // Status markah opens on Sem II / IV (the current semester) when that semester has classes; Analisis markah opens on
  // the latest semester with marks. A semester picked in the URL always wins.
  const t = terms.includes(Number(sp.t)) ? Number(sp.t) : view === "status" && terms.includes(2) ? 2 : (terms.at(-1) ?? 1);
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
  // Status view: which test (D1–D3); default the latest test that has any marks this semester
  const tests = (await q<{ test: number }>(`select distinct test from diagnostic where session = $1 and term = $2 order by 1`, [session, t])).map((r) => r.test);
  const dt = [1, 2, 3].includes(Number(sp.d)) ? Number(sp.d) : (tests.at(-1) ?? 1);
  const href = (x: Partial<Search>) => `/diagnostic?${new URLSearchParams(Object.entries({ session, t: String(t), prog, p, jur, sub: subs, class: cls, v: view === "status" ? "status" : "", d: view === "status" ? String(dt) : "", ...x })
    .filter(([, v]) => v) as [string, string][])}`;

  const subjOpts = await q<{ subject: string }>(
    view === "status" ? `select distinct subject from teaching where session = $1 and term = $2 order by 1` : `select distinct subject from v_diag where session = $1 and term = $2 order by 1`, [session, t]);
  const title = [subs && `Subjek ${named(subs)}`, prog && named(prog), p && named(p, (x) => SHORT[x]), jur && named(jur, jurName), cls && `Kelas ${cls}`].filter(Boolean).join(" · ");
  const pill = (on: boolean) => `whitespace-nowrap rounded-lg px-4 py-1.5 text-center font-medium ${on ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`;

  const header = (
    <>
      <PageHeader title="Diagnostik" sub={view === "status"
        ? <>Status kemasukan markah Diagnostik {dt} bagi {TERM[t]}: kelas, subjek, pensyarah dan pelajar yang belum ada markah.{title && <> Pilihan: <b>{title}</b>.</>}</>
        : <>Ujian Diagnostik 1, 2 dan 3 bagi {TERM[t]}: markah (%), gred, dan perbandingan dengan PSPM.{title && <> Pilihan: <b>{title}</b>.</>}</>}>
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <input type="hidden" name="t" value={t} />
          {view === "status" && <><input type="hidden" name="v" value="status" /><input type="hidden" name="d" value={dt} /></>}
          <MultiSelect name="prog" value={prog} all="Semua program" label="Program" options={["SDS", "SES"].map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="p" value={p} all="Semua sistem" label="Sistem" options={sisOpts.map((x) => ({ value: x, label: SHORT[x] }))} />
          <MultiSelect name="jur" value={jur} all="Semua jurusan" label="Jurusan" options={jurOpts.map((x) => ({ value: x, label: jurName(x) }))} />
          <MultiSelect name="sub" value={subs} all="Semua subjek" label="Subjek" options={subjOpts.map((s) => ({ value: s.subject, label: s.subject }))} />
        </Filters>
      </PageHeader>

      <p className="-mt-2 mb-3 text-xs text-muted">Nota: D3 = Ultimate Spark.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm" role="tablist" aria-label="Paparan">
          <Link href={href({ v: "", d: "", class: "" })} scroll={false} className={pill(view === "analisis")}>Analisis markah</Link>
          <Link href={href({ v: "status", class: "", t: sp.t ? String(t) : "" })} scroll={false} className={pill(view === "status")}>Status markah</Link>
        </div>
        <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm">
          {[1, 2].map((x) => terms.includes(x) ? (
            <Link key={x} href={href({ t: String(x), class: "", d: "" })} scroll={false} className={pill(x === t)}>{TERM[x]}</Link>
          ) : <span key={x} className="rounded-lg px-4 py-1.5 text-center font-medium text-muted/40">{TERM[x]}</span>)}
        </div>
        {view === "status" && (
          <div className="grid grid-cols-3 rounded-xl border border-line bg-white p-1 text-sm">
            {[1, 2, 3].map((x) => <Link key={x} href={href({ d: String(x), class: "" })} scroll={false} className={pill(x === dt)}>D{x}</Link>)}
          </div>
        )}
        {view === "status" && canUpload && (
          <Link href={`/admin/data?s=${encodeURIComponent(session)}${user.role === "admin" ? "&t=diagnostik" : ""}`} className="btn !min-h-9 self-center !px-4 text-sm">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V4m0 0-4 4m4-4 4 4M4 20h16" /></svg>
            Muat naik diagnostik
          </Link>
        )}
      </div>
    </>
  );

  if (view === "status")
    return <>{header}<GradeStatus kind="diag" user={user} session={session} term={t} test={dt} alCodes={alCodes} subs={subs} cls={cls} sub={sub ?? ""}
      href={(x) => href(x as Partial<Search>)} /></>;

  const [byTest, pspm, subjects, spread, bins, classes] = await Promise.all([
    q<Agg & { test: number }>(`select test, ${AGG} from v_diag where ${where} and ($5 = '' or class = $5) group by test order by test`, [...args, cls]),
    q<{ ng: string | null; n: number; counts: Record<string, number> | null }>(
      `select avg(ng) ng, count(*)::int n, (select jsonb_object_agg(grade, c) from (select grade, count(*) c from v_result
         where ${where} and ($5 = '' or class = $5) group by grade) g) counts
       from v_result where ${where} and ($5 = '' or class = $5)`, [...args, cls]),
    q<{ subject: string; aliran_label: string; n: number; m1: string | null; m2: string | null; m3: string | null; g1: string | null; g2: string | null; g3: string | null;
        pass1: string | null; pass2: string | null; pass3: string | null; pspm: string | null }>(
      `select d.subject, d.aliran_label, count(distinct matric)::int n,
              ${PER_TEST("avg(mark)", "m")}, ${PER_TEST("avg(ng)", "g")}, ${PER_TEST("100.0 * avg(is_pass::int)", "pass")},
              (select avg(r.ng) from v_result r where r.session = d.session and r.term = d.term and r.subject = d.subject and r.aliran_label = d.aliran_label) pspm
       from v_diag d where ${where} group by d.session, d.term, d.subject, d.aliran_label order by d.aliran_label, d.subject`, args),
    q<{ test: number; grade: string; c: number }>(`select test, grade, count(*)::int c from v_diag where ${where} and ($5 = '' or class = $5) group by 1, 2`, [...args, cls]),
    q<{ test: number; bin: number; c: number }>(
      `select test, least(9, floor(mark / 10))::int bin, count(*)::int c from v_diag where ${where} and ($5 = '' or class = $5) group by 1, 2`, [...args, cls]),
    sub ? q<{ class: string; aliran_label: string; n: number; m1: string | null; m2: string | null; m3: string | null; pass1: string | null; pass2: string | null; pass3: string | null; pspm: string | null }>(
      `select d.class, d.aliran_label, count(distinct matric)::int n,
              ${PER_TEST("avg(mark)", "m")}, ${PER_TEST("100.0 * avg(is_pass::int)", "pass")},
              (select avg(r.ng) from v_result r where r.session = d.session and r.term = d.term and r.subject = d.subject and r.class = d.class and r.aliran_label = d.aliran_label) pspm
       from v_diag d where ${where} group by d.session, d.term, d.subject, d.class, d.aliran_label order by d.class, d.aliran_label`, args) : Promise.resolve([]),
  ]);

  // Name list: subject + class chosen; only results this user may see (own subject: every class; other subjects: own students)
  const scope = resultScope(user, 6, { session: "d.session", matric: "d.matric", subject: "d.subject" });
  const names = sub && cls ? await q<{
    matric: string; name: string; aliran_label: string; tov: string | null; etr: string | null;
    m1: string | null; g1: string | null; m2: string | null; g2: string | null; m3: string | null; g3: string | null; pspm: string | null;
  }>(
    `select d.matric, max(d.student_name) name, max(d.aliran_label) aliran_label, max(d.tov_grade) tov, max(d.etr_grade) etr,
            ${PER_TEST("max(d.mark)", "m")}, ${PER_TEST("max(d.grade)", "g")},
            (select r.grade from v_result r where r.session = $1 and r.term = $2 and r.matric = d.matric and r.subject = $4) pspm
     from v_diag d join enrolment e on e.session = d.session and e.term = d.term and e.matric = d.matric
     where d.session = $1 and d.term = $2 and ${anyOf("d.aliran", "$3")} and d.subject = $4 and d.class = $5 and ${scope.sql}
     group by d.matric order by max(d.student_name)`, [...args, cls, ...scope.params]) : [];
  const classTotal = sub && cls ? (classes.find((c) => c.class === cls)?.n ?? 0) : 0;

  // Tests present (D3 appears only once its marks exist); "last" = the latest of them
  const TS = byTest.length ? byTest.map((x) => x.test) : [1, 2];
  const last = TS.at(-1)!;
  const at = (k: number) => byTest.find((x) => x.test === k);
  const counts = (test: number) => Object.fromEntries(spread.filter((s) => s.test === test).map((s) => [s.grade, s.c]));
  const chain = (k: keyof Agg, f: (v: unknown) => string) => (
    <span className="flex flex-wrap items-baseline gap-x-1.5 text-xl tabular-nums sm:text-2xl">
      {TS.map((x, i) => <span key={x} className="contents">{i > 0 && <span className="text-sm text-muted">→</span>}<span>{at(x) ? f(at(x)![k]) : "—"}</span></span>)}
    </span>
  );
  const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${fmt.n0(v)}%`);
  const val = (r: Record<string, unknown>, pre: string, k: number) => r[`${pre}${k}`] as string | null;
  const DL = TS.map((x) => `D${x}`).join(" → ");
  const change = (a: string | null, b: string | null) => {
    const dm = a !== null && b !== null ? Number(b) - Number(a) : null;
    return <td className={`num ${dm === null ? "" : dm > 0.5 ? "pos" : dm < -0.5 ? "neg" : ""}`}>{dm === null ? "—" : `${dm >= 0 ? "+" : "−"}${Math.abs(dm).toFixed(1)}`}</td>;
  };

  return (
    <>
      {header}
      {!byTest.length ? (
        <Empty>Tiada markah diagnostik untuk pilihan ini. Markah dimuat naik oleh pensyarah atau Ketua Unit di halaman Muat naik diagnostik.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Pelajar (${DL})`} value={chain("n", (v) => String(v))} />
            <Stat label="Min markah" value={chain("mark", (v) => (v === null ? "—" : `${Number(v).toFixed(1)}%`))} sub="purata markah peratus" />
            <Stat label="Lulus (C ke atas)" value={chain("pct_pass", pct)} sub={`Gred A ${TS.map((x) => pct(at(x)?.pct_a)).join(" → ")}`} />
            <Stat label="Min NG" value={chain("ng", (v) => fmt.n2(v))} sub={pspm[0]?.n ? `PSPM: min NG ${fmt.n2(pspm[0].ng)}` : "PSPM belum ada"} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title={`Taburan gred: ${TS.map((x) => `D${x}`).join(", ")} dan PSPM`} hint="Peratus pelajar mengikut gred. Gred diagnostik dikira daripada markah (A 80–100 … F 0–34).">
              <GradeSpread rows={[
                ...TS.map((x) => ({ label: `Diagnostik ${x}`, total: at(x)?.n ?? 0, counts: counts(x) })),
                ...(pspm[0]?.n ? [{ label: "PSPM", total: pspm[0].n, counts: pspm[0].counts ?? {} }] : []),
              ]} />
            </Card>
            <Card title="Taburan markah" hint="Bilangan pelajar mengikut julat markah (%).">
              <GroupedBars int domain={[0, Math.max(1, ...bins.map((b) => b.c))]}
                series={TS.map((x) => ({ key: `d${x}`, label: `Diagnostik ${x}`, color: TEST_COLOR[x - 1] }))}
                rows={Array.from({ length: 10 }, (_, i) => ({
                  label: i === 9 ? "90+" : `${i * 10}`,
                  ...Object.fromEntries(TS.map((x) => [`d${x}`, bins.find((b) => b.test === x && b.bin === i)?.c ?? 0])),
                }))} />
            </Card>
          </div>

          {!sub ? (
            <Card className="mt-6" title="Mengikut subjek" hint={`Min markah dan min NG bagi ${TS.map((x) => `D${x}`).join(", ")} dan PSPM. Tekan subjek untuk butiran kelas.`}>
              <div className="hidden overflow-x-auto md:block">
                <table className="tbl text-sm">
                  <thead><tr><th>Subjek</th><th>Program</th><th className="num">Pelajar</th>{TS.map((x) => <th key={x} className="num">D{x} %</th>)}<th className="num">D1 → D{last}</th>
                    {TS.map((x) => <th key={x} className="num">NG D{x}</th>)}<th className="num">NG PSPM</th><th className="num">Lulus D{last}</th></tr></thead>
                  <tbody>
                    {subjects.map((s) => (
                      <tr key={s.subject + s.aliran_label}>
                        <td><Link href={href({ sub: s.subject, p: s.aliran_label })} className="font-semibold text-navy-700 hover:underline">{s.subject}</Link><Go /></td>
                        <td className="text-muted">{SHORT[s.aliran_label]}</td><td className="num">{s.n}</td>
                        {TS.map((x) => <td key={x} className={`num ${x === last ? "font-semibold" : ""}`}>{fmt.n1(val(s, "m", x))}</td>)}
                        {change(s.m1, val(s, "m", last))}
                        {TS.map((x) => <td key={x} className="num">{fmt.n2(val(s, "g", x))}</td>)}
                        <td className="num text-muted">{fmt.n2(s.pspm)}</td>
                        <td className="num">{pct(val(s, "pass", last))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="-mx-5 divide-y divide-line md:hidden">
                {subjects.map((s) => (
                  <Link key={s.subject + s.aliran_label} href={href({ sub: s.subject, p: s.aliran_label })} className="block px-5 py-3 active:bg-navy-50">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-navy-900">{s.subject} <span className="chip ml-1 bg-navy-50 px-2 py-0.5 text-[11px] text-navy-800">{SHORT[s.aliran_label]}</span></p>
                      <p className="text-xs text-muted">{s.n} pelajar<Go /></p>
                    </div>
                    <div className="mt-2 grid gap-2 text-center" style={{ gridTemplateColumns: `repeat(${TS.length + 2}, minmax(0, 1fr))` }}>
                      {([...TS.map((x) => [`D${x}`, `${fmt.n1(val(s, "m", x))}%`]), [`NG D${last}`, fmt.n2(val(s, "g", last))], ["NG PSPM", fmt.n2(s.pspm)]]).map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-paper py-1.5"><p className="text-[10px] text-muted">{k}</p><p className="text-sm font-bold tabular-nums text-navy-900">{v}</p></div>
                      ))}
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="mt-6" title={`Kelas · ${sub}`} hint={`Tekan kelas untuk senarai pelajar dengan markah ${TS.map((x) => `D${x}`).join(", ")} dan gred PSPM.`}>
              <div className="mb-3 text-sm"><Link href={href({ sub: "", class: "" })} className="text-navy-700 hover:underline">← Semua subjek</Link></div>
              <div className="overflow-x-auto">
                <table className="tbl text-sm">
                  <thead><tr><th>Kelas</th><th>Program</th><th className="num">Pelajar</th>{TS.map((x) => <th key={x} className="num">D{x} %</th>)}
                    <th className="num">Lulus D{last}</th><th className="num">NG PSPM</th></tr></thead>
                  <tbody>
                    {classes.map((c) => (
                      <tr key={c.class + c.aliran_label} className={c.class === cls ? "bg-navy-50" : ""}>
                        <td><Link href={href({ class: c.class, p: c.aliran_label })} className="font-semibold text-navy-700 hover:underline">{c.class}</Link><Go /></td>
                        <td className="text-muted">{SHORT[c.aliran_label]}</td><td className="num">{c.n}</td>
                        {TS.map((x) => <td key={x} className={`num ${x === last ? "font-semibold" : ""}`}>{fmt.n1(val(c, "m", x))}</td>)}
                        <td className="num">{pct(val(c, "pass", last))}</td>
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
                      {TS.map((x) => <th key={x} className="num">D{x}</th>)}<th className="text-center">PSPM</th></tr></thead>
                    <tbody>
                      {names.map((r, i) => (
                        <tr key={r.matric}>
                          <td className="text-xs text-muted">{i + 1}</td>
                          <td><Link href={`/students/${r.matric}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-900 hover:underline">{r.name}</Link></td>
                          <td className="text-center text-xs">{r.tov ?? "—"}</td><td className="text-center text-xs font-semibold">{r.etr ?? "—"}</td>
                          {TS.map((x) => {
                            const m = val(r, "m", x), g = val(r, "g", x);
                            return <td key={x} className="num whitespace-nowrap">{m === null ? "—" : <>{Number(m).toFixed(0)}% <Pill g={g} /></>}</td>;
                          })}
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
