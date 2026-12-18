import Link from "next/link";
import { requireUser, pageSession } from "@/lib/session";
import { classStats, rankBy, defaultMetric, sistemAverage, METRICS, fmtMetric, type Metric, type ClassStat,
  seesSubjectProfile, subjectProfile, classJourney, studentsToWatch, CLASS_GROUP_ORDER, groupName, groupOf, groupsIn,
  prestasiSubjects, sessionJurusan } from "@/lib/classPerf";
import { pick, picks } from "@/lib/multi";
import { JURUSAN_ORDER, jur } from "@/lib/awards";
import MultiSelect from "@/components/MultiSelect";
import { PrintButton, OneJourney, type JourneyPoint } from "@/components/charts";
import { SISTEM_ORDER } from "@/lib/awards";
import { q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { SISTEM } from "@/lib/awards";
import { PageHeader, Card, Empty, Filters, Go, Stat, PrintHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelas" };

/**
 * Kelas: which class a student is in, and who teaches each class × subject, for Sem I and Sem II side by side.
 * No results are shown, so every user sees every class. The Perubahan view lists class changes between semesters
 * (read from enrolment and teaching) and within a semester (class_log, written by uploads and corrections).
 */
type Search = { session?: string; s?: string; k?: string; v?: string; t?: string; m?: string; sis?: string; sub?: string; jur?: string };
type Stu = { matric: string; name: string; c1: string | null; c2: string | null; label: string | null; aliran: string | null; jurusan?: string | null };
type Log = { id: string; term: number; kind: string; matric: string | null; name: string | null; class: string; subject: string | null; old_value: string | null; new_value: string | null; changed_at: string; source: string | null };

const T = { 1: "Sem I / III", 2: "Sem II / IV" } as const;
const LIMIT = 60;

export default async function KelasPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions, hasT2, teachT2 } = await sessionMeta(session);
  const view = sp.v === "perubahan" ? "perubahan" : sp.v === "prestasi" ? "prestasi" : "kelas";
  // Semester for results: the one asked for, else Sem II / IV once its results are in, else Sem I / III
  const term = sp.t === "2" && (hasT2 || teachT2) ? 2 : sp.t === "1" ? 1 : hasT2 ? 2 : 1;
  const search = (sp.s ?? "").trim().toUpperCase().slice(0, 60);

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

  // Filters (Prestasi kelas and Cari kelas): Subjek, Sistem (class groups), Jurusan, Semester.
  // Prestasi kelas: subjects the user may see per class (prestasiSubjects); Cari kelas shows no results, so every subject taught.
  const filtered = view === "prestasi" || (view === "kelas" && !k);
  const [subjOpts, jurHere] = view === "perubahan" ? [[], []] : await Promise.all([
    view === "prestasi" ? prestasiSubjects(user, session)
      : q<{ subject: string }>(`select distinct subject from teaching where session = $1 order by 1`, [session]).then((r) => r.map((x) => x.subject)),
    sessionJurusan(session),
  ]);
  const jurOpts = [...JURUSAN_ORDER.filter((j) => jurHere.includes(j)), ...jurHere.filter((j) => !JURUSAN_ORDER.includes(j)).sort()];
  const fSub = pick(sp.sub, subjOpts), fSis = pick(sp.sis, CLASS_GROUP_ORDER), fJur = pick(sp.jur, jurOpts);
  const subP = picks(fSub), sisP = picks(fSis), jurP = picks(fJur);
  // Semester on Cari kelas: empty = both semesters side by side
  const sem = sp.t === "1" ? 1 : sp.t === "2" && (hasT2 || teachT2 || has.e2 || has.t2) ? 2 : 0;
  const hasSem2 = hasT2 || teachT2 || has.e2 || has.t2;

  const href = (x: Partial<Search>) => {
    const p = new URLSearchParams({ session, ...(view !== "kelas" ? { v: view } : {}), ...(sp.t ? { t: sp.t } : {}),
      ...(fSub ? { sub: fSub } : {}), ...(fSis ? { sis: fSis } : {}), ...(fJur ? { jur: fJur } : {}) });
    for (const [key, val] of Object.entries(x)) { if (val) p.set(key, val); else p.delete(key); }
    return `/kelas?${p}`;
  };
  const kelasLink = (c: string | null) => c
    ? <Link href={href({ k: c, s: "", v: "" })} className="font-medium text-navy-700 hover:underline">{c}</Link>
    : <span className="text-muted">—</span>;
  // Every user may open a student's profile (class and lecturers); results there follow the usual rules
  const studentName = (m: string, n: string) =>
    <><Link href={`/students/${m}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-700 hover:underline">{n}</Link><Go /></>;
  const staffList = (codes: string | null) => codes
    ? <span>{codes.split(", ").map((c, i) => <span key={c}>{i > 0 && ", "}<span className="font-medium" title={staffName.get(c)}>{c}</span> <span className="text-xs text-muted">{staffName.get(c)}</span></span>)}</span>
    : <span className="text-muted">—</span>;
  const moved = (a: string | null, b: string | null) => !!a && !!b && a !== b;
  const Changed = () => <span className="chip ml-1.5 bg-amber-50 text-[11px] text-amber-800 ring-1 ring-amber-200">bertukar</span>;
  const sem2Note = !has.e2 && !has.t2 ? <p className="mt-3 text-xs text-muted">Senarai Sem II / IV belum dimuat naik untuk sesi ini.</p> : null;

  const header = (
    <>
      <PrintHeader title="Kelas" sub={`Sesi ${session} · ${view === "prestasi" || k ? T[term as 1 | 2] : ""}`} />
      <PageHeader title="Kelas" sub="Kelas setiap pelajar dan pensyarah setiap subjek bagi Sem I dan Sem II, rekod pertukaran kelas, dan prestasi setiap kelas merentas semua subjek.">
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          {view !== "kelas" && <input type="hidden" name="v" value={view} />}
          {k && view === "kelas" && <>
            <input type="hidden" name="k" value={k} />
            {fSub && <input type="hidden" name="sub" value={fSub} />}{fSis && <input type="hidden" name="sis" value={fSis} />}{fJur && <input type="hidden" name="jur" value={fJur} />}
          </>}
          {view === "kelas" && !k && search && <input type="hidden" name="s" value={search} />}
          {view === "prestasi" && sp.m && <input type="hidden" name="m" value={sp.m} />}
          {filtered && <>
            {subjOpts.length > 0 && <MultiSelect name="sub" value={fSub} all="Semua subjek" label="Subjek" options={subjOpts.map((x) => ({ value: x, label: x }))} />}
            <MultiSelect name="sis" value={fSis} all="Semua sistem" label="Sistem" options={CLASS_GROUP_ORDER.map((x) => ({ value: x, label: groupName(x) }))} />
            <MultiSelect name="jur" value={fJur} all="Semua jurusan" label="Jurusan" options={jurOpts.map((x) => ({ value: x, label: jur(x) }))} />
          </>}
          {(view === "prestasi" || k) && (
            <select name="t" defaultValue={String(term)} className="input" aria-label="Semester">
              <option value="1">{T[1]}</option>{(hasT2 || teachT2) && <option value="2">{T[2]}</option>}
            </select>
          )}
          {view === "kelas" && !k && (
            <select name="t" defaultValue={sem ? String(sem) : ""} className="input" aria-label="Semester">
              <option value="">Semua semester</option><option value="1">{T[1]}</option>{hasSem2 && <option value="2">{T[2]}</option>}
            </select>
          )}
        </Filters>
      </PageHeader>
      <div className="no-print mb-4 flex">
        <div className="grid grid-cols-3 rounded-xl border border-line bg-white p-1 text-sm" aria-label="Paparan">
          {(["kelas", "prestasi", "perubahan"] as const).map((x) => (
            <Link key={x} href={`/kelas?session=${encodeURIComponent(session)}${x !== "kelas" ? `&v=${x}` : ""}`} scroll={false}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center font-medium sm:px-4 ${view === x ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>
              {x === "kelas" ? "Cari kelas" : x === "prestasi" ? "Prestasi kelas" : "Perubahan kelas"}</Link>
          ))}
        </div>
      </div>
    </>
  );

  if (view === "prestasi") {
    const all = await classStats(session, term, { subs: subP, jurs: jurP });
    const avail = (Object.keys(METRICS) as Metric[]).filter((m) => all.some((s) => s[m] !== null));
    const metric: Metric = sp.m && sp.m in METRICS && avail.includes(sp.m as Metric) ? (sp.m as Metric) : defaultMetric(all);
    const ranked = rankBy(all, metric).filter((s) => !sisP.length || sisP.includes(s.label));
    // With a subject or jurusan chosen, ranks and averages cover only that choice
    const avgName = subP.length || jurP.length ? "Purata pilihan" : "Purata KMK";
    const groups = groupsIn(ranked.map((s) => s.label));
    const vals = (l: string) => ranked.filter((s) => s.label === l && s[metric] !== null).map((s) => s[metric] as number);
    const maxOf = (l: string) => (vals(l).length ? Math.max(...vals(l)) : 0);
    const minOf = (l: string) => (vals(l).length ? Math.min(...vals(l)) : 0);
    const mHref = (m: Metric) => href({ m, k: "", s: "" });
    const dl = `/api/kelas?${new URLSearchParams({ session, t: String(term), m: metric, ...(fSis ? { sis: fSis } : {}), ...(fSub ? { sub: fSub } : {}), ...(fJur ? { jur: fJur } : {}) })}`;
    const cols: Metric[] = ["pngs", "p35", "p40", "lulus", "capai", "ng", "lj", "alla", "tov", "d1", "d2", "d3"].filter((m) => avail.includes(m as Metric)) as Metric[];
    return (
      <>
        {header}
        <div className="no-print mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted">Susun ikut</span>
          {avail.map((m) => (
            <Link key={m} href={mHref(m)} scroll={false} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${m === metric ? "bg-navy-900 text-white" : "bg-white text-muted ring-1 ring-line hover:text-navy-900"}`}>{METRICS[m].label}</Link>
          ))}
          <span className="ml-auto flex gap-2">
            <a href={dl + "&format=xlsx"} className="btn !min-h-9 !px-3 text-xs">Excel</a>
            <PrintButton label="PDF" className="!min-h-9 !px-3 text-xs" />
          </span>
          <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } .kp-rank { width: 100%; } .kp-rank th, .kp-rank td { padding: 3px 5px !important; font-size: 9.5px !important; line-height: 1.25; white-space: nowrap; } .kp-rank thead { display: table-header-group; } .kp-rank tr { break-inside: avoid; } }`}</style>
        </div>
        {(subP.length > 0 || jurP.length > 0) && (
          <p className="mb-4 text-xs text-muted">
            Ditapis: {[subP.length ? `subjek ${subP.join(", ")}` : "", jurP.length ? `jurusan ${jurP.map(jur).join(", ")}` : ""].filter(Boolean).join(" · ")}.
            {" "}Kedudukan dan purata dikira dengan {subP.length ? "subjek" : "pelajar"} pilihan sahaja.
            {subP.length > 0 && " PNGS merangkumi semua subjek, jadi ukuran PNGS tidak dipaparkan."}
          </p>
        )}
        {!ranked.length ? <Card><Empty>Tiada kelas untuk {subP.length || sisP.length || jurP.length ? "pilihan penapis ini" : "sesi dan semester ini"}.</Empty></Card> : (
          <div className="space-y-6">
            {groups.map((l) => {
              const g = ranked.filter((s) => s.label === l).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.class.localeCompare(b.class));
              const avg = sistemAverage(all, l, metric); const hi = Math.max(maxOf(l), avg ?? -1e9), lo = Math.min(minOf(l), avg ?? 1e9);
              // Bars start a little below the lowest class so differences between classes are visible
              const base = lo - (hi - lo) * 0.25;
              const bar = (v: number | null) => (v === null ? null : Math.max(3, ((v - base) / ((hi - base) || 1)) * 100));
              const avgPos = avg !== null ? bar(avg) : null;
              return (
                <Card key={l} title={`${groupName(l)} · ${g.length} kelas`} className="print:break-inside-auto"
                  hint={`Disusun ikut ${METRICS[metric].label}, ${T[term as 1 | 2]}. ${avgName} ${groupName(l)}: ${fmtMetric(metric, avg)}. Kelas dengan nilai sama berkongsi kedudukan.${l.includes("+") ? " Semua pelajar kelas dikira." : ` Kelas campuran turut disenaraikan, dikira dengan pelajar ${groupName(l)} sahaja.`}`}>
                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="tbl kp-rank">
                      <thead><tr><th className="num">#</th><th>Kelas</th><th className="num">Pelajar</th><th className="min-w-40">{METRICS[metric].label}</th>
                        {cols.filter((c) => c !== metric).map((c) => <th key={c} className="num whitespace-nowrap">{METRICS[c].label}</th>)}</tr></thead>
                      <tbody>{g.map((s) => (
                        <tr key={s.class}>
                          <td className="num font-semibold text-navy-900">{s.rank ?? "—"}</td>
                          <td><Link href={href({ v: "", k: s.class, s: "", t: String(term) })} className="font-semibold text-navy-700 hover:underline">{s.class}</Link></td>
                          <td className="num text-muted">{s.n}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <span className="w-12 shrink-0 text-right font-semibold tabular-nums text-navy-900">{fmtMetric(metric, s[metric])}</span>
                              <span className="relative h-2.5 flex-1 rounded-full bg-navy-50">
                                {bar(s[metric]) !== null && <span className={`absolute inset-y-0 left-0 rounded-full ${avg !== null && (s[metric] as number) >= avg ? "bg-navy-600" : "bg-[#e0242b]"}`} style={{ width: `${bar(s[metric])}%` }} />}
                                {avgPos !== null && <span className="absolute -inset-y-1 w-0.5 bg-kgold" style={{ left: `${avgPos}%` }} title={`${avgName} ${fmtMetric(metric, avg)}`} />}
                              </span>
                            </div>
                          </td>
                          {cols.filter((c) => c !== metric).map((c) => <td key={c} className="num tabular-nums">{fmtMetric(c, s[c])}</td>)}
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] text-muted">Bar biru: sama atau melepasi {avgName.toLowerCase()} · merah: di bawah purata · garis kuning: {avgName.toLowerCase()}. Bar bermula sedikit di bawah kelas terendah supaya beza antara kelas jelas.</p>
                </Card>
              );
            })}
          </div>
        )}
      </>
    );
  }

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
      {fSub && <input type="hidden" name="sub" value={fSub} />}{fSis && <input type="hidden" name="sis" value={fSis} />}
      {fJur && <input type="hidden" name="jur" value={fJur} />}{sem > 0 && <input type="hidden" name="t" value={String(sem)} />}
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
    // Performance of this class this semester (all subjects), ranked within its sistem, and both semesters' places
    const [st1, st2, journey, watch, canProfile] = await Promise.all([
      classStats(session, 1), (hasT2 || teachT2) ? classStats(session, 2) : Promise.resolve([] as ClassStat[]),
      classJourney(session, term, k), studentsToWatch(session, term, k), seesSubjectProfile(user, session, k),
    ]);
    const statsT = term === 2 ? st2 : st1;
    const rm = defaultMetric(statsT);
    const rankedT = rankBy(statsT, rm);
    const me = rankedT.find((x) => x.class === k && x.whole);
    // a mixed class also sits in each of its sistem's tables, counting only that sistem's students
    const parts = rankedT.filter((x) => x.class === k && !x.whole).sort((a, b) => CLASS_GROUP_ORDER.indexOf(a.label) - CLASS_GROUP_ORDER.indexOf(b.label));
    const place = (stats: ClassStat[]) => { const m = defaultMetric(stats); const r = rankBy(stats, m).find((x) => x.class === k && x.whole); return r?.rank ? `${r.rank} / ${r.of}` : "—"; };
    const profile = canProfile ? await subjectProfile(session, term, k) : [];
    const jPoints: JourneyPoint[] = [
      { label: "TOV", ng: journey.tov, grade: null, mark: null, kind: "tov" },
      ...(["d1", "d2", "d3"] as const).filter((d) => journey[d] !== null).map((d) => ({ label: d.toUpperCase(), ng: journey[d], grade: null, mark: null, kind: "diag" as const })),
      ...(journey.pspm !== null ? [{ label: "PSPM", ng: journey.pspm, grade: null, mark: null, kind: "pspm" as const }] : []),
    ];
    const n1 = studs.filter((r) => r.c1 === k).length, n2 = studs.filter((r) => r.c2 === k).length;
    const out = studs.filter((r) => r.c1 === k && moved(r.c1, r.c2)).length, inn = studs.filter((r) => r.c2 === k && moved(r.c1, r.c2)).length;
    return (
      <>
        {header}
        {searchBox}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Link href={href({ k: "", s: "" })} className="text-sm text-navy-700 hover:underline">← Semua kelas</Link>
          <h2 className="text-xl font-bold text-navy-900">Kelas {k}</h2>
          {groupOf(studs.map((x) => x.label)) && <span className="text-sm text-muted">{groupName(groupOf(studs.map((x) => x.label)))}</span>}
        </div>
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="stat"><p className="stat-label">Pelajar {T[1]}</p><p className="stat-value">{n1}</p></div>
          <div className="stat"><p className="stat-label">Pelajar {T[2]}</p><p className="stat-value">{has.e2 ? n2 : "—"}</p></div>
          <div className="stat"><p className="stat-label">Keluar ke kelas lain</p><p className="stat-value">{out}</p><p className="stat-sub">selepas Sem I</p></div>
          <div className="stat"><p className="stat-label">Masuk dari kelas lain</p><p className="stat-value">{inn}</p><p className="stat-sub">untuk Sem II</p></div>
        </div>
        <div className="space-y-6">
          {me && (
            <Card title={`Prestasi kelas · ${T[term as 1 | 2]}`} className="break-inside-avoid"
              hint={`Semua subjek pelajar kelas ini. Kedudukan antara kelas ${groupName(me.label)} ikut ${METRICS[rm].label}.`}
              action={<PrintButton label="PDF" className="no-print !min-h-9 !px-3 text-xs" />}>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Kedudukan" value={me.rank ? `${me.rank} / ${me.of}` : "—"} sub={`${T[1]}: ${place(st1)}${st2.length ? ` · ${T[2]}: ${place(st2)}` : ""}`} />
                <Stat label="Min PNGS" value={fmtMetric("pngs", me.pngs)} sub={`Purata KMK ${fmtMetric("pngs", sistemAverage(statsT, me.label, "pngs"))}`} />
                <Stat label="% capai sasaran" value={fmtMetric("capai", me.capai)} sub={`Purata KMK ${fmtMetric("capai", sistemAverage(statsT, me.label, "capai"))}`} />
                <Stat label="% lulus semua" value={fmtMetric("lulus", me.lulus)} sub={`Semua A: ${fmtMetric("alla", me.alla)}`} />
              </div>
              {parts.length > 0 && (
                <p className="mt-3 text-xs text-muted">
                  Kelas ini juga disenaraikan dalam jadual setiap sistem, dikira dengan pelajar sistem itu sahaja:{" "}
                  {parts.map((x, i) => <span key={x.label}>{i > 0 && " · "}<b className="text-navy-900">{groupName(x.label)}</b> ({x.n} pelajar): {x.rank ? `${x.rank} / ${x.of}` : "—"}, {METRICS[rm].label} {fmtMetric(rm, x[rm])}</span>)}
                </p>
              )}
              {jPoints.some((x) => x.ng !== null) && (
                <div className="mt-5">
                  <p className="mb-1 text-sm font-semibold text-navy-900">Perjalanan kelas</p>
                  <OneJourney s={{ subject: k, points: jPoints, etr1: journey.etr, etr2: null, etr1Grade: journey.etr?.toFixed(2) ?? null, etr2Grade: null, split: null, end1: jPoints.at(-1)!.label }} height={200} />
                  <p className="text-[11px] text-muted">Min NG kelas bagi semua subjek: TOV, Diagnostik (gred ditukar kepada NG) dan PSPM. Garis putus-putus: min sasaran.</p>
                </div>
              )}
            </Card>
          )}
          {canProfile && profile.length > 0 && (
            <Card title="Profil subjek" className="break-inside-avoid"
              hint="Min NG kelas bagi setiap subjek berbanding min KMK bagi subjek dan sistem yang sama. Hijau: sama atau melepasi min KMK; merah: di bawah.">
              <div className="overflow-x-auto">
                <table className="tbl print-compact">
                  <thead><tr><th>Subjek</th><th>Pensyarah</th><th className="num">Pelajar</th><th className="num">Min NG kelas</th><th className="num">Min NG KMK</th><th className="num">Beza</th><th className="num">% capai sasaran</th><th className="num">Lonjakan</th></tr></thead>
                  <tbody>{profile.map((r) => {
                    const d = r.ng !== null && r.kmk !== null ? Math.round(r.ng * 100) - Math.round(r.kmk * 100) : null;
                    return (
                      <tr key={r.subject}>
                        <td className={`font-semibold ${d === null ? "text-navy-900" : d >= 0 ? "text-[#15803d]" : "text-[#b51c22]"}`}>{r.subject}</td>
                        <td>{staffList(r.staff)}</td><td className="num text-muted">{r.n}</td>
                        <td className="num font-semibold tabular-nums">{fmtMetric("ng", r.ng)}</td><td className="num tabular-nums text-muted">{fmtMetric("ng", r.kmk)}</td>
                        <td className={`num tabular-nums font-semibold ${d === null ? "" : d >= 0 ? "text-[#15803d]" : "text-[#b51c22]"}`}>{d === null ? "—" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${(Math.abs(d) / 100).toFixed(2)}`}</td>
                        <td className="num tabular-nums">{fmtMetric("capai", r.capai)}</td><td className="num tabular-nums">{fmtMetric("lj", r.lj)}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            </Card>
          )}
          {watch.length > 0 && (
            <Card title={`Pelajar perlu perhatian (${watch.length})`} className="break-inside-avoid" hint={`Pelajar kelas ini yang belum capai sasaran dalam dua subjek atau lebih, ${T[term as 1 | 2]}.`}>
              <div className="overflow-x-auto">
                <table className="tbl print-compact">
                  <thead><tr><th>Nama</th><th>No. matrik</th><th className="num">Subjek bawah sasaran</th><th>Gred</th></tr></thead>
                  <tbody>{watch.map((r) => (
                    <tr key={r.matric}><td>{studentName(r.matric, r.name)}</td><td className="text-xs tabular-nums text-muted">{r.matric}</td>
                      <td className="num font-semibold text-[#b51c22]">{r.n}</td><td className="text-sm">{r.subjects}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          )}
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

  // Every class, with how many students each semester
  const classes = await q<{ class: string; label: string | null; n1: number; n2: number; out: number; inn: number; subj: number;
                            jurs: string | null; s1: string | null; s2: string | null; tt1: boolean; tt2: boolean }>(
    `with e as (select e1.matric, e1.class c1, e2.class c2, e1.aliran from enrolment e1
                left join enrolment e2 on e2.session = e1.session and e2.term = 2 and e2.matric = e1.matric
                where e1.session = $1 and e1.term = 1
                union all
                select e2.matric, null, e2.class, e2.aliran from enrolment e2
                where e2.session = $1 and e2.term = 2 and not exists (select 1 from enrolment x where x.session = $1 and x.term = 1 and x.matric = e2.matric)),
          k as (select c1 class from e where c1 is not null union select c2 from e where c2 is not null
                union select class from teaching where session = $1)
     select k.class,
            (select string_agg(distinct a.label, '+' order by a.label) from e join aliran a on a.code = e.aliran where e.c1 = k.class or e.c2 = k.class) label,
            (select count(*) from e where e.c1 = k.class)::int n1,
            (select count(*) from e where e.c2 = k.class)::int n2,
            (select count(*) from e where e.c1 = k.class and e.c2 is not null and e.c2 <> k.class)::int out,
            (select count(*) from e where e.c2 = k.class and e.c1 is not null and e.c1 <> k.class)::int inn,
            (select count(distinct subject) from teaching t where t.session = $1 and t.class = k.class)::int subj,
            (select string_agg(distinct a.jurusan, ',') from e join aliran a on a.code = e.aliran where e.c1 = k.class or e.c2 = k.class) jurs,
            (select string_agg(distinct subject, ',') from teaching t where t.session = $1 and t.class = k.class and t.term = 1) s1,
            (select string_agg(distinct subject, ',') from teaching t where t.session = $1 and t.class = k.class and t.term = 2) s2,
            exists (select 1 from teaching t where t.session = $1 and t.class = k.class and t.term = 1) tt1,
            exists (select 1 from teaching t where t.session = $1 and t.class = k.class and t.term = 2) tt2
     from k order by k.class`, [session]);
  // Which classes pass the filters (Subjek, Sistem, Jurusan, Semester). Search results use the same test.
  const meta = new Map(classes.map((r) => [r.class, r]));
  const anyFilter = subP.length > 0 || sisP.length > 0 || jurP.length > 0 || sem > 0;
  const list = (v: string | null) => (v ? v.split(",") : []);
  const inTerm = (r: (typeof classes)[number], t: number) => (t === 1 ? r.n1 > 0 || r.tt1 : r.n2 > 0 || r.tt2);
  /** useSub: false where the subject is checked on its own (a lecturer's subject × class list). */
  const classOk = (c: string | null, useSub = true) => {
    if (!c) return false;
    if (!anyFilter) return true;
    const r = meta.get(c);
    if (!r) return false;
    if (sisP.length && !sisP.includes(r.label ?? "")) return false;
    if (jurP.length && !list(r.jurs).some((j) => jurP.includes(j))) return false;
    if (sem && !inTerm(r, sem)) return false;
    const subs = sem === 1 ? list(r.s1) : sem === 2 ? list(r.s2) : [...list(r.s1), ...list(r.s2)];
    if (useSub && subP.length && !subs.some((x) => subP.includes(x))) return false;
    return true;
  };
  const filterNote = anyFilter
    ? [subP.length ? `subjek ${subP.join(", ")}` : "", sisP.length ? `sistem ${sisP.map(groupName).join(", ")}` : "",
       jurP.length ? `jurusan ${jurP.map(jur).join(", ")}` : "", sem ? T[sem as 1 | 2] : ""].filter(Boolean).join(" · ")
    : "";


  // Search: students, lecturers and subjects
  if (search) {
    const like = `%${search}%`;
    const [studsAll, staffAll, subjAll] = await Promise.all([
      q<Stu>(`select s.matric, s.name, e1.class c1, e2.class c2, a.label, coalesce(e1.aliran, e2.aliran) aliran, a.jurusan
              from student s
              left join enrolment e1 on e1.session = $1 and e1.term = 1 and e1.matric = s.matric
              left join enrolment e2 on e2.session = $1 and e2.term = 2 and e2.matric = s.matric
              left join aliran a on a.code = coalesce(e1.aliran, e2.aliran)
              where (e1.matric is not null or e2.matric is not null) and (s.matric ilike $2 || '%' or s.name ilike $3)
              order by s.name limit ${anyFilter ? 3000 : LIMIT}`, [session, search, like]),
      q<{ code: string; name: string; unit: string | null; t1: string | null; t2: string | null }>(
        `select s.code, s.name, s.unit,
                string_agg(t.subject || ' ' || t.class, ', ' order by t.subject, t.class) filter (where t.term = 1) t1,
                string_agg(t.subject || ' ' || t.class, ', ' order by t.subject, t.class) filter (where t.term = 2) t2
         from staff s join teaching t on t.staff_id = s.id and t.session = $1
         where upper(s.code) = $2 or s.name ilike $3 group by s.code, s.name, s.unit order by s.name limit ${anyFilter ? 1000 : LIMIT}`, [session, search, like]),
      q<{ class: string; l1: string | null; l2: string | null }>(
        `select t.class, string_agg(s.code, ', ' order by s.code) filter (where t.term = 1) l1,
                string_agg(s.code, ', ' order by s.code) filter (where t.term = 2) l2
         from teaching t join staff s on s.id = t.staff_id where t.session = $1 and upper(t.subject) = $2 group by 1 order by 1`, [session, search]),
    ]);
    // Filters: a student by their own sistem and jurusan and their class(es) in the semester chosen;
    // a lecturer's subject × class list and a subject's classes by the class filters
    const studs = studsAll.filter((r) => {
      const cs = sem === 1 ? [r.c1] : sem === 2 ? [r.c2] : [r.c1, r.c2];
      if (!cs.some(Boolean)) return false;
      if (sisP.length && !sisP.some((g) => g.split("+").includes(r.label ?? ""))) return false;
      if (jurP.length && !jurP.includes(r.jurusan ?? "")) return false;
      if (subP.length) {
        const pairs: [string | null, 1 | 2][] = sem === 1 ? [[r.c1, 1]] : sem === 2 ? [[r.c2, 2]] : [[r.c1, 1], [r.c2, 2]];
        if (!pairs.some(([c, t]) => { const m = c ? meta.get(c) : undefined; return !!m && list(t === 1 ? m.s1 : m.s2).some((x) => subP.includes(x)); })) return false;
      }
      return true;
    }).slice(0, LIMIT);
    const keep = (v: string | null, t: number) => {
      if (!v || (sem && sem !== t)) return null;
      const out = v.split(", ").filter((x) => { const [sb, c] = x.split(" "); return (!subP.length || subP.includes(sb)) && classOk(c, false); });
      return out.length ? out.join(", ") : null;
    };
    const staff = staffAll.map((r) => ({ ...r, t1: keep(r.t1, 1), t2: keep(r.t2, 2) })).filter((r) => !anyFilter || r.t1 || r.t2).slice(0, LIMIT);
    const subj = subjAll.filter((r) => classOk(r.class, false));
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
          {filterNote && <p className="text-xs text-muted">Ditapis: {filterNote}.</p>}
          {none && <Card><Empty>Tiada kelas, pelajar, pensyarah atau subjek sepadan dengan &quot;{search}&quot; dalam sesi {session}{anyFilter ? " bagi penapis dipilih" : ""}.</Empty></Card>}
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

  const shown = classes.filter((r) => classOk(r.class));
  return (
    <>
      {header}
      {searchBox}
      <Card title={anyFilter ? "Kelas dipilih" : "Semua kelas"}
        hint={anyFilter ? `${shown.length} daripada ${classes.length} kelas. Ditapis: ${filterNote}. Tekan kelas untuk pelajar dan pensyarahnya.` : `${classes.length} kelas. Tekan kelas untuk pelajar dan pensyarahnya.`}>
        {!shown.length ? <Empty>{classes.length ? "Tiada kelas bagi penapis dipilih." : "Tiada kelas untuk sesi ini."}</Empty> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Kelas</th><th>Sistem</th><th>Jurusan</th><th className="num">Pelajar {T[1]}</th><th className="num">Pelajar {T[2]}</th><th className="num">Keluar</th><th className="num">Masuk</th><th className="num">Subjek</th></tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={r.class}>
                  <td>{kelasLink(r.class)}</td>
                  <td className="whitespace-nowrap text-muted">{r.label ? groupName(r.label) : ""}</td>
                  <td className="whitespace-nowrap text-muted">{jurOpts.filter((j) => list(r.jurs).includes(j)).map(jur).join(", ")}</td>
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
