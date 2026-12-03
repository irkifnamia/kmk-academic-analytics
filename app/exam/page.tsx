import Link from "next/link";
import { requireUser, currentSession, staffScope } from "@/lib/session";
import { q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { sessionMeta } from "@/lib/meta";
import { PageHeader, Stat, Card, Empty, Filters, fmt, Go } from "@/components/ui";
import { GradeSpread, DivergingBars, BandSpread } from "@/components/charts";
import { GRADES } from "@/components/palette";

export const dynamic = "force-dynamic";
export const metadata = { title: "Peperiksaan" };

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
type Search = { session?: string; t?: string; prog?: string; sub?: string };

export default async function ExamPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const t = hasT2 && sp.t !== "1" ? 2 : 1;
  const prog = PROGS.includes(sp.prog ?? "") ? sp.prog! : "";
  const base = [session, t, prog];

  const kP = q<Record<string, string>>(
    `select count(*) n, count(distinct matric) students, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
            100.0 * avg((ng >= 3.67)::int) pct_am, 100.0 * avg((ng >= 2)::int) pct_pass, avg(score) score,
            100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr
     from v_result where session = $1 and term = $2 and ($3 = '' or aliran_label = $3)`, base);

  const subjectsP = q<{
    aliran_label: string; subject: string; unit: string; n: number; ng: string; score: string | null;
    pct_a: string; pct_etr: string | null; grades: Record<string, number>; bands: Record<string, number>; bmkpm: string | null;
  }>(
    `select v.aliran_label, v.subject, v.unit, count(*)::int n, avg(v.ng) ng, avg(v.score) score,
            100.0 * avg((v.grade = 'A')::int) pct_a,
            100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
            (select jsonb_object_agg(grade, c) from (select grade, count(*) c from v_result x
               where x.session = v.session and x.term = v.term and x.aliran_label = v.aliran_label and x.subject = v.subject group by grade) g) grades,
            (select jsonb_object_agg(band, c) from (select band, count(*) c from v_result x
               where x.session = v.session and x.term = v.term and x.aliran_label = v.aliran_label and x.subject = v.subject and band is not null group by band) b) bands,
            max(bm.ng_bmkpm) bmkpm
     from v_result v
     left join benchmark bm on bm.session = v.session and bm.term = v.term and bm.aliran_label = v.aliran_label and bm.subject = v.subject
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3)
     group by v.session, v.term, v.aliran_label, v.subject, v.unit
     order by v.aliran_label, v.unit, v.subject`, base);

  const [[k], subjects] = await Promise.all([kP, subjectsP]);
  const subjectList = [...new Set(subjects.map((s) => s.subject))].sort();
  const sub = subjectList.includes(sp.sub ?? "") ? sp.sub! : subjectList[0] ?? "";
  const scope = staffScope(user, "st", 5);

  const classesP = q<{
    class: string; aliran_label: string; n: number; ng: string; pct_a: string; score: string | null; pct_etr: string | null;
    lecturers: { id: number; name: string; code: string; visible: boolean }[] | null;
  }>(
    `select v.class, v.aliran_label, count(*)::int n, avg(v.ng) ng, 100.0 * avg((v.grade = 'A')::int) pct_a,
            avg(v.score) score, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
            (select jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name, 'code', st.code, 'visible', ${scope.sql}))
               from teaching tc join staff st on st.id = tc.staff_id
               where tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject) lecturers
     from v_result v
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3) and v.subject = $4
     group by v.session, v.term, v.class, v.aliran_label, v.subject
     order by avg(v.score) desc nulls last, v.class`, [...base, sub, ...scope.params]);

  const lecturersP = q<{ staff_id: number; name: string; code: string; visible: boolean; classes: number; n: number; ng: string; score: string | null; pct_etr: string | null }>(
    `select st.id staff_id, st.name, st.code, ${scope.sql} visible, count(distinct v.class)::int classes, count(*)::int n,
            avg(v.ng) ng, avg(v.score) score, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr
     from v_result v
     join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
     join staff st on st.id = tc.staff_id
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3) and v.subject = $4
     group by st.id order by avg(v.score) desc nulls last`, [...base, sub, ...scope.params]);

  const matrixP = q<{ tov: string; grade: string; n: number }>(
    `select coalesce(tov_grade, '—') tov, grade, count(*)::int n from v_result
     where session = $1 and term = $2 and ($3 = '' or aliran_label = $3) and subject = $4 group by 1, 2`, [...base, sub]);
  const [classes, lecturers, matrix] = await Promise.all([classesP, lecturersP, matrixP]);
  const tovRows = GRADES.filter((g) => matrix.some((m) => m.tov === g)).concat(matrix.some((m) => m.tov === "—") ? ["—"] : []);
  const gradeCols = GRADES.filter((g) => matrix.some((m) => m.grade === g));
  const cell = (tov: string, g: string) => matrix.find((m) => m.tov === tov && m.grade === g)?.n ?? 0;
  const matMax = Math.max(1, ...matrix.map((m) => m.n));
  const etrIdx = (tov: string) => (tov === "—" ? -1 : Math.max(0, GRADES.indexOf(tov) - 1));

  let hidden = 0;
  const lecLabel = new Map(lecturers.map((l) => [l.staff_id, l.visible ? `${l.code} · ${l.name}` : `Pensyarah ${++hidden}`]));
  const subRows = subjects.filter((s) => s.subject === sub);
  const subN = subRows.reduce((a, x) => a + x.n, 0);
  const subMean = subN ? subRows.reduce((a, x) => a + Number(x.score ?? 0) * x.n, 0) / subN : 0;
  const href = (p: Partial<Search>) => `/exam?${new URLSearchParams({ session, t: String(t), prog, sub, ...p } as Record<string, string>)}`;

  return (
    <>
      <PageHeader title="Analisis peperiksaan" sub="Prestasi PSPM mengikut subjek, kelas dan pensyarah, berbanding TOV dan min nasional BMKPM.">
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(t)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <select name="prog" defaultValue={prog} className="input">
            <option value="">Semua program</option>{PROGS.map((p) => <option key={p} value={p}>{SHORT[p]}</option>)}
          </select>
          <input type="hidden" name="sub" value={sub} />
        </Filters>
      </PageHeader>

      {!subjects.length ? <Empty>Tiada keputusan untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Min NG" value={fmt.n2(k.ng)} sub={`${k.students} pelajar · ${k.n} gred`} />
            <Stat label="Gred A" value={fmt.pct(k.pct_a)} sub="daripada semua gred" />
            <Stat label="A dan A-" value={fmt.pct(k.pct_am)} sub="NG ≥ 3.67" />
            <Stat label="Lulus" value={fmt.pct(k.pct_pass)} sub="gred C ke atas" />
            <Stat label="Capai sasaran" value={fmt.pct(k.pct_etr)} sub="gred ≥ TOV + 1 gred" />
            <Stat label="Lonjakan min" value={fmt.sign(k.score)} sub="NG PSPM − NG TOV" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
            <Card title="Taburan gred mengikut subjek" hint="Peratus pelajar bagi setiap gred">
              <GradeSpread rows={subjects.map((s) => ({ label: `${s.subject} ${SHORT[s.aliran_label]}`, total: s.n, counts: s.grades ?? {} }))} />
            </Card>
            <Card title="Prestasi subjek" hint="Pilih subjek untuk lihat kelas dan pensyarah">
              <div className="-mx-5 divide-y divide-line">
                {subjects.map((s) => {
                  const diff = s.bmkpm === null ? null : Number(s.ng) - Number(s.bmkpm);
                  return (
                    <Link key={s.aliran_label + s.subject} href={href({ sub: s.subject })}
                      className={`grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-2.5 text-sm hover:bg-navy-50 ${s.subject === sub ? "bg-navy-50" : ""}`}>
                      <span><span className="font-semibold text-navy-900">{s.subject}</span> <span className="text-xs text-muted">{SHORT[s.aliran_label]} · {s.n} pelajar</span></span>
                      <span className="text-right tabular-nums"><span className="font-semibold">{fmt.n2(s.ng)}</span>
                        <span className={`ml-1 text-xs ${diff === null ? "text-muted" : diff >= 0 ? "pos" : "neg"}`}>{diff === null ? "" : `${fmt.sign(diff)} BMKPM`}</span></span>
                      <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted">capai sasaran {fmt.n0(s.pct_etr)}%</span>
                    </Link>
                  );
                })}
              </div>
            </Card>
          </div>

          {sub && (
            <section className="mt-10">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-bold text-navy-900">Subjek {sub}</h2>
                <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
                  {subjectList.map((s) => (
                    <Link key={s} href={href({ sub: s })} className={`chip shrink-0 ${s === sub ? "bg-navy-700 text-white" : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>{s}</Link>
                  ))}
                </div>
              </div>

              <div className="grid gap-6 xl:grid-cols-2">
                <Card title="Pensyarah mengikut beza lonjakan"
                  hint={`Lonjakan min pelajar pensyarah (NG PSPM − NG TOV) tolak lonjakan min KMK bagi subjek ini (${fmt.sign(subMean)}).${user.role === "admin" || user.role === "management" ? "" : " Nama di luar skop anda tidak dipaparkan."}`}>
                  <DivergingBars rows={lecturers.map((l) => ({
                    label: l.visible ? l.code : (lecLabel.get(l.staff_id) ?? "").replace("Pensyarah ", "P"),
                    value: Number(l.score ?? 0) - subMean,
                    highlight: user.role !== "lecturer" || l.staff_id === user.id,
                  }))} />
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium text-navy-700">Jadual pensyarah</summary>
                    <div className="mt-2 overflow-x-auto">
                      <table className="tbl">
                        <thead><tr><th>Pensyarah</th><th className="num">Kelas</th><th className="num">Pelajar</th><th className="num">NG</th><th className="num">Capai sasaran</th><th className="num">Lonjakan</th></tr></thead>
                        <tbody>{lecturers.map((l) => (
                          <tr key={l.staff_id} className={l.staff_id === user.id ? "bg-amber-50" : ""}>
                            <td className={l.visible ? "" : "text-muted"}>{l.visible ? <Link href={listHref({ session, t, sub, p: prog, staff: l.code })} className="text-navy-700 hover:underline">{lecLabel.get(l.staff_id)}</Link> : lecLabel.get(l.staff_id)}</td>
                            <td className="num">{l.classes}</td><td className="num">{l.n}</td><td className="num">{fmt.n2(l.ng)}</td>
                            <td className="num">{fmt.n0(l.pct_etr)}%</td><td className="num font-semibold">{fmt.sign(l.score)}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </details>
                </Card>

                <div className="grid gap-6">
                  <Card title="Dari TOV ke PSPM" hint="Bilangan pelajar. Bingkai kuning = capai sasaran. Tekan nombor untuk senarai pelajar.">
                    <div className="overflow-x-auto">
                      <table className="w-full border-separate border-spacing-1 text-center text-xs tabular-nums">
                        <thead><tr><th className="text-left font-medium text-muted">TOV \ PSPM</th>{gradeCols.map((g) => <th key={g} className="font-semibold text-navy-900">{g}</th>)}</tr></thead>
                        <tbody>{tovRows.map((tv) => (
                          <tr key={tv}>
                            <td className="text-left font-semibold text-navy-900">{tv}</td>
                            {gradeCols.map((g) => {
                              const n = cell(tv, g);
                              const hit = etrIdx(tv) >= 0 && GRADES.indexOf(g) <= etrIdx(tv);
                              const a = n ? 0.12 + 0.88 * (n / matMax) : 0;
                              return (
                                <td key={g} className={`h-9 min-w-9 rounded-md p-0 ${hit && n ? "ring-2 ring-inset ring-kgold" : ""}`}
                                  style={{ background: n ? `rgba(44,54,145,${a})` : "#f5f6fa", color: a > 0.5 ? "#fff" : "#1a1f3d" }}>
                                  {n ? <Link href={listHref({ session, t, sub, p: prog, tov: tv, grade: g })} className="flex h-9 items-center justify-center hover:underline">{n}</Link> : ""}</td>
                              );
                            })}
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </Card>
                  <Card title="Band pencapaian">
                    <BandSpread rows={subRows.map((s) => ({ label: SHORT[s.aliran_label], counts: s.bands ?? {} }))} />
                  </Card>
                </div>
              </div>

              <Card title="Kelas" className="mt-6" hint={`Disusun ikut lonjakan. "vs KMK" = lonjakan kelas tolak lonjakan min KMK subjek ini (${fmt.sign(subMean)}). Tekan kelas untuk senarai pelajar.`}>
                <div className="hidden overflow-x-auto md:block">
                  <table className="tbl">
                    <thead><tr><th className="w-10">#</th><th>Kelas</th><th>Program</th><th>Pensyarah</th><th className="num">Pelajar</th><th className="num">Min NG</th><th className="num">% A</th><th className="num">Capai sasaran</th><th className="num">Lonjakan</th><th className="num">vs KMK</th></tr></thead>
                    <tbody>{classes.map((c, i) => (
                      <tr key={c.class + c.aliran_label}>
                        <td className="text-xs tabular-nums text-muted">{i + 1}</td>
                        <td><Link href={listHref({ session, t, sub, class: c.class, p: c.aliran_label })} className="font-semibold text-navy-700 hover:underline">{c.class}</Link><Go /></td><td className="text-muted">{SHORT[c.aliran_label]}</td>
                        <td className="text-xs">{(c.lecturers ?? []).map((l) => lecLabel.get(l.id) ?? (l.visible ? l.code : "—")).join(", ")}</td>
                        <td className="num">{c.n}</td><td className="num">{fmt.n2(c.ng)}</td><td className="num">{fmt.n0(c.pct_a)}%</td>
                        <td className="num">{fmt.n0(c.pct_etr)}%</td><td className="num font-semibold">{fmt.sign(c.score)}</td>
                        <td className={`num ${c.score === null ? "" : fmt.tone(Number(c.score) - subMean)}`}>{c.score === null ? "—" : fmt.sign(Number(c.score) - subMean)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                {/* Phone: one card per class, ranked by lonjakan */}
                <div className="-mx-5 divide-y divide-line md:hidden">
                  {classes.map((c, i) => {
                    const lecs = (c.lecturers ?? []).map((l) => lecLabel.get(l.id) ?? (l.visible ? l.code : "—")).join(", ");
                    const vs = c.score === null ? null : Number(c.score) - subMean;
                    return (
                      <Link key={c.class + c.aliran_label} href={listHref({ session, t, sub, class: c.class, p: c.aliran_label })} className="block px-5 py-3.5 active:bg-navy-50">
                        <div className="flex items-center gap-3">
                          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${i === 0 ? "bg-kgold text-navy-950" : "bg-navy-50 text-navy-800"}`}>{i + 1}</span>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold leading-tight text-navy-900">{c.class}
                              <span className="chip ml-2 bg-navy-50 px-2 py-0.5 align-middle text-[11px] text-navy-800">{SHORT[c.aliran_label]}</span></p>
                            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
                              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
                              <span className="truncate">{lecs || "—"}</span><span className="shrink-0">· {c.n} pelajar</span>
                            </p>
                          </div>
                          <Go />
                        </div>
                        <div className="mt-2.5 grid grid-cols-4 gap-2 text-center">
                          {([["Min NG", fmt.n2(c.ng)], ["% A", `${fmt.n0(c.pct_a)}%`], ["Capai sasaran", `${fmt.n0(c.pct_etr)}%`]] as const).map(([k, v]) => (
                            <div key={k} className="rounded-lg bg-paper px-1 py-1.5"><p className="text-[10px] leading-tight text-muted">{k}</p><p className="mt-0.5 text-sm font-bold tabular-nums text-navy-900">{v}</p></div>
                          ))}
                          <div className="rounded-lg bg-navy-50 px-1 py-1.5">
                            <p className="text-[10px] leading-tight text-muted">Lonjakan</p>
                            <p className="mt-0.5 text-sm font-bold tabular-nums text-navy-900">{fmt.sign(c.score)}</p>
                            {vs !== null && <p className={`text-[10px] font-semibold tabular-nums ${fmt.tone(vs) || "text-muted"}`}>{fmt.sign(vs)} vs KMK</p>}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </Card>
            </section>
          )}
          <p className="mt-6 text-xs text-muted">NG = nilai gred (A = 4.00). TOV Sem I / III = gred SPM (Sains) atau Diagnostik 1 (Perakaunan, Sains Komputer, SC/DC); TOV Sem II / IV = gred PSPM I / III. Sasaran = satu gred di atas TOV. Lonjakan = NG PSPM − NG TOV. Beza lonjakan = lonjakan kumpulan tolak lonjakan min KMK.</p>
        </>
      )}
    </>
  );
}
