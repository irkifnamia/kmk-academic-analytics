import Link from "next/link";
import { requireUser, pageSession } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { sessionMeta } from "@/lib/meta";
import { PNGS_BINS } from "@/lib/students";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { unitChoices } from "@/lib/unit";
import { PageHeader, Stat, Card, Empty, Filters, MultiSelect, fmt, Go, kekalText } from "@/components/ui";
import { pick, anyOf } from "@/lib/multi";
import { GradeSpread, BandSpread, Histogram } from "@/components/charts";
import { GradeStatus, ViewToggle } from "@/components/GradeStatus";
import { PngsRange } from "@/components/PngsRange";
import { atLeast, type PngsRow } from "@/lib/pngs";

export const dynamic = "force-dynamic";
export const metadata = { title: "PSPM" };

type Search = { session?: string; t?: string; sis?: string; jur?: string; u?: string; v?: string; class?: string; sub?: string; tab?: string };
/** PNGS below this is flagged in the aliran table and the PNGS histogram. */
const RISK = 3;
const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** College-wide PSPM: subjects, bands, PNGS and aliran, filtered by semester, sistem, jurusan and unit. */
/** Grade lists for "Lihat pelajar": pass = C and above (NG ≥ 2.00) */
const PASS = "A,A-,B+,B,B-,C+,C";
const FAIL = "C-,D+,D,F";
const NOT_A = "A-,B+,B,B-,C+,C,C-,D+,D,F";

export default async function PspmPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions, hasT2, hasStudentT2 } = await sessionMeta(session);
  const view = sp.v === "status" ? "status" : "analisis";
  // Analisis has two tabs, PNGS (first) and Subjek; the tab stays in the URL so filters keep it
  const tab = sp.tab === "subjek" ? "subjek" : "pngs";
  // Status view may open Sem II / IV before its PSPM is out (that is when it is useful)
  const t = view === "status" ? (sp.t === "2" || (sp.t !== "1" && hasT2) ? 2 : 1) : hasT2 && sp.t !== "1" ? 2 : 1;
  const units = (await q<{ code: string }>(`select distinct unit code from subject where counted and unit is not null order by 1`)).map((r) => r.code);
  const sis = pick(sp.sis, SISTEM_ORDER);
  const jr = pick(sp.jur, JURUSAN_ORDER);
  const unit = pick(sp.u, units);
  const base = [session, t, sis, jr, unit];
  const W = `v.session = $1 and v.term = $2 and ${anyOf("v.aliran_label", "$3")} and ${anyOf("v.jurusan", "$4")} and ${anyOf("v.unit", "$5")}`;
  // PNGS is per student: the unit filter keeps students who take one of that unit's subjects
  const WS = `st.session = $1 and st.term = $2 and ${anyOf("a.label", "$3")} and ${anyOf("a.jurusan", "$4")}
    and ($5 = '' or exists (select 1 from v_result r where r.session = st.session and r.term = st.term and r.matric = st.matric and r.unit = any(string_to_array($5, ','))))`;
  const FROM_ST = `from student_term st
    join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
    join aliran a on a.code = e.aliran
    join student s on s.matric = st.matric`;
  const stTerm = hasStudentT2 ? t : 1;

  const qs = (x: Record<string, string>) => `/exam?${new URLSearchParams(Object.entries({ session, t: String(t), sis, jur: jr, u: unit,
    v: view === "status" ? "status" : "", class: sp.class ?? "", sub: sp.sub ?? "", tab: view === "status" || tab === "pngs" ? "" : tab, ...x }).filter(([, v]) => v))}`;
  const head = (
    <>
      <PageHeader title="Analisis PSPM" sub={view === "status" ? `Status gred PSPM bagi ${t === 1 ? "Sem I / III" : "Sem II / IV"}: kelas, subjek, pensyarah dan pelajar yang belum ada gred PSPM.` : "Prestasi PSPM mengikut subjek, band, PNGS dan aliran, berbanding TOV dan min nasional BMKPM."}>
        <Filters>
          {view === "status" && <input type="hidden" name="v" value="status" />}
          {view !== "status" && tab !== "pngs" && <input type="hidden" name="tab" value={tab} />}
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="t" defaultValue={String(t)} className="input">
            <option value="1">PSPM Sem I / III</option>{(hasT2 || view === "status") && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <MultiSelect name="sis" value={sis} all="Semua sistem" label="Sistem" options={SISTEM_ORDER.map((x) => ({ value: x, label: SISTEM[x] }))} />
          <MultiSelect name="jur" value={jr} all="Semua jurusan" label="Jurusan" options={JURUSAN_ORDER.map((x) => ({ value: x, label: jur(x) }))} />
          <MultiSelect name="u" value={unit} all="Semua unit" label="Unit" options={units.map((x) => ({ value: x, label: title(x) }))} />
        </Filters>
      </PageHeader>
      <ViewToggle a={qs({ v: "", class: "", sub: "" })} b={qs({ v: "status", class: "", sub: "" })} on={view} />
    </>
  );
  if (view === "status")
    return <>{head}<GradeStatus kind="pspm" user={user} session={session} term={t} sis={sis} jur={jr} unit={unit}
      cls={sp.class ?? ""} sub={sp.sub ?? ""} href={qs} /></>;

  const [[k], subjects, dist, byAliran, myUnits, pngsRaw] = await Promise.all([
    q<Record<string, string>>(
      `select count(*) n, count(distinct matric) students, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
              100.0 * avg((ng >= 3.67)::int) pct_am, 100.0 * avg((ng >= 2)::int) pct_pass, avg(score) score,
              100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr,
              count(*) filter (where tov_grade = 'A') tova, count(*) filter (where tov_grade = 'A' and grade = 'A') kekal
       from v_result v where ${W}`, base),
    q<{ aliran_label: string; subject: string; unit: string; n: number; ng: string; pct_etr: string | null; tova: number; kekal: number;
        grades: Record<string, number>; bands: Record<string, number> | null; bmkpm: string | null }>(
      `with g as (select v.aliran_label, v.subject, v.unit, count(*)::int n, avg(v.ng) ng,
                         100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr, max(bm.ng_bmkpm) bmkpm,
                         count(*) filter (where v.tov_grade = 'A')::int tova, count(*) filter (where v.tov_grade = 'A' and v.grade = 'A')::int kekal
                  from v_result v
                  left join benchmark bm on bm.session = v.session and bm.term = v.term and bm.aliran_label = v.aliran_label and bm.subject = v.subject
                  where ${W} group by 1, 2, 3),
            gr as (select aliran_label, subject, jsonb_object_agg(grade, c) grades from
                     (select v.aliran_label, v.subject, v.grade, count(*) c from v_result v where ${W} group by 1, 2, 3) x group by 1, 2),
            bd as (select aliran_label, subject, jsonb_object_agg(band, c) bands from
                     (select v.aliran_label, v.subject, v.band, count(*) c from v_result v where ${W} and v.band is not null group by 1, 2, 3) x group by 1, 2)
       select g.*, gr.grades, bd.bands from g left join gr using (aliran_label, subject) left join bd using (aliran_label, subject)
       order by g.aliran_label, g.unit, g.subject`, base),
    q<{ bin: number; n: number }>(
      `select width_bucket(st.pngs, array[2, 2.5, 3, 3.25, 3.5, 3.75, 4]) bin, count(*)::int n ${FROM_ST} where ${WS.replace("st.term = $2", `$2::int > 0 and st.term = ${stTerm}`)} group by 1`, base),
    q<{ aliran: string; jurusan: string; label: string; n: number; p1: string | null; p2: string | null; pngk: string | null;
        pct4: string | null; risk: number; pl: string | null; pp: string | null }>(
      `select e.aliran, a.jurusan, a.label, (count(*) filter (where st.term = ${stTerm}))::int n,
              avg(st.pngs) filter (where st.term = 1) p1, avg(st.pngs) filter (where st.term = 2) p2,
              avg(st.pngk) filter (where st.term = ${stTerm}) pngk, 100.0 * avg((st.pngs >= 4)::int) filter (where st.term = ${stTerm}) pct4,
              (count(*) filter (where st.term = ${stTerm} and st.pngs < ${RISK}))::int risk,
              avg(st.pngs) filter (where st.term = ${stTerm} and s.gender = 'L') pl, avg(st.pngs) filter (where st.term = ${stTerm} and s.gender = 'P') pp
       ${FROM_ST} where ${WS.replace("st.term = $2", "$2::int > 0")}
       group by e.aliran, a.jurusan, a.label having count(*) filter (where st.term = ${stTerm}) > 0 order by e.aliran`, base),
    unitChoices(user),
    // Analisis PNGS: students per PNGS value and aliran (no names), same students as Taburan PNGS
    q<{ pngs: string; aliran: string; label: string; jurusan: string; n: number }>(
      `select st.pngs, e.aliran, a.label, a.jurusan, count(*)::int n ${FROM_ST}
       where ${WS.replace("st.term = $2", `$2::int > 0 and st.term = ${stTerm}`)} and st.pngs is not null group by 1, 2, 3, 4`, base),
  ]);

  const unitOf = (sub: string) => subjects.find((s) => s.subject === sub)?.unit;
  const bins = PNGS_BINS.map((b, i) => ({ label: b.label, n: dist.find((d) => d.bin === i)?.n ?? 0, alert: b.hi <= RISK }));
  const binTotal = bins.reduce((a, b) => a + b.n, 0);
  const lbl = (s: { subject: string; aliran_label: string }) => `${s.subject} ${SISTEM[s.aliran_label] ?? s.aliran_label}`;
  const sem = t === 1 ? "Sem I / III" : "Sem II / IV";
  const pngsSem = t === 1 || !hasStudentT2 ? "Sem I / III" : "Sem II / IV";
  const pngsRows: PngsRow[] = pngsRaw.map((r) => ({ pngs: Number(r.pngs), aliran: r.aliran, jurusan: r.jurusan, sistem: SISTEM[r.label] ?? r.label, jurName: jur(r.jurusan), n: r.n }));
  const p4 = atLeast(pngsRows, 4), p35 = atLeast(pngsRows, 3.5);
  // PNGS figures open the student list with this page's filters (PNGS keeps students who take one of the unit's subjects)
  const pngsList = { session, t: stTerm, p: sis, jur: jr, unit };
  // "Lihat pelajar": the students behind a figure, with this page's filters
  const pl = (x: Parameters<typeof listHref>[0]) => listHref({ session, t, p: sis, jur: jr, unit, ...x });

  return (
    <>
      {head}

      {!subjects.length ? <Empty>Tiada keputusan untuk pilihan ini.</Empty> : (
        <>
          <div role="tablist" aria-label="Pilih analisis PSPM" className="no-print mb-4 grid grid-cols-2 gap-1.5 sm:max-w-md">
            {([["pngs", "PNGS"], ["subjek", "Subjek"]] as const).map(([id, label]) => (
              <Link key={id} role="tab" aria-selected={tab === id} href={qs({ tab: id === "pngs" ? "" : id })} scroll={false}
                className={`rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm ${tab === id
                  ? "bg-navy-900 text-white shadow-sm" : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>{label}</Link>
            ))}
          </div>
          {tab === "pngs" ? (
            <>
              <div className="grid items-start gap-6 lg:grid-cols-[15rem_1fr]">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                  <Stat label="PNGS 4.00" value={p4.n} sub={`${fmt.pct(p4.pct)} daripada ${p4.total} pelajar · ${pngsSem}`} href={p4.n ? listHref({ ...pngsList, pmin: "4.00" }) : undefined} />
                  <Stat label="PNGS 3.50 ke atas" value={p35.n} sub={`${fmt.pct(p35.pct)} daripada ${p35.total} pelajar · ${pngsSem}`} href={p35.n ? listHref({ ...pngsList, pmin: "3.50" }) : undefined} />
                </div>
                <Card title="Analisis PNGS" hint={`PNGS ${pngsSem}. Seret dua pemegang (atau pilih julat cepat, atau taip nilai) untuk memilih julat PNGS; kedua-dua hujung dikira, jadi 3.50–4.00 termasuk 4.00. Bar biru = pelajar dalam julat. Tekan bilangan untuk senarai pelajar.`}>
                  {pngsRows.length ? <PngsRange rows={pngsRows} list={pngsList} /> : <p className="hint">Tiada PNGS untuk pilihan ini.</p>}
                </Card>
              </div>
              <Card className="mt-6" title="Taburan PNGS" hint={`PNGS ${pngsSem}, ${binTotal} pelajar. Merah = di bawah ${RISK.toFixed(2)}. Tekan bar untuk senarai pelajar.`}>
                <Histogram bins={bins} hrefs={bins.map((_, i) => listHref({ session, t: stTerm, p: sis, bin: i }))} />
              </Card>
              <Card className="mt-6" title="Mengikut aliran" hint={`PNGS dan PNGK setiap aliran. ${sem}. Tekan bilangan pelajar untuk senarai.`}>
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead><tr><th>Aliran</th><th>Sistem</th><th className="num">Pelajar</th><th className="num">PNGS I/III</th><th className="num">PNGS II/IV</th>
                      <th className="num">PNGK</th><th className="num">% 4.00</th><th className="num">PNGS &lt; {RISK.toFixed(2)}</th><th className="num">L / P</th></tr></thead>
                    <tbody>{byAliran.map((a) => (
                      <tr key={a.aliran}>
                        <td><span className="font-semibold text-navy-900">{a.aliran}</span> <span className="text-xs text-muted">{jur(a.jurusan)}</span></td>
                        <td className="whitespace-nowrap text-muted">{SISTEM[a.label]}</td>
                        <td className="num"><Link href={listHref({ session, t: stTerm, aliran: a.aliran })} className="font-semibold text-navy-700 hover:underline">{a.n}</Link><Go /></td>
                        <td className="num">{fmt.n2(a.p1)}</td><td className="num">{fmt.n2(a.p2)}</td>
                        <td className="num font-semibold">{fmt.n2(a.pngk)}</td><td className="num">{fmt.n1(a.pct4)}</td>
                        <td className={`num ${a.risk ? "neg font-semibold" : "text-muted"}`}>{a.risk ? <Link href={listHref({ session, t: stTerm, aliran: a.aliran, below: RISK })} className="hover:underline">{a.risk}</Link> : 0}</td>
                        <td className="num text-xs text-muted">{fmt.n2(a.pl)} / {fmt.n2(a.pp)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </Card>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                <Stat label="Min NG" value={fmt.n2(k.ng)} sub={`${k.students} pelajar · ${k.n} gred`} />
                <Stat label="Gred A" value={fmt.pct(k.pct_a)} sub="daripada semua gred" href={pl({ grade: "A" })} />
                <Stat label="A dan A-" value={fmt.pct(k.pct_am)} sub="NG ≥ 3.67" href={pl({ grade: "A,A-" })} />
                <Stat label="Lulus" value={fmt.pct(k.pct_pass)} href={pl({ grade: PASS })}
                  sub={<>gred C ke atas · <Link href={pl({ grade: FAIL })} className="no-print text-kred-600 hover:underline">tidak lulus</Link></>} />
                <Stat label="Capai sasaran" value={fmt.pct(k.pct_etr)} href={pl({ etr: "capai" })}
                  sub={<>gred ≥ TOV + 1 gred · <Link href={pl({ etr: "belum" })} className="no-print text-kred-600 hover:underline">tidak capai</Link></>} />
                <Stat label="Lonjakan min" value={fmt.sign(k.score)} sub="NG PSPM − NG TOV" />
                <Stat label="Kekal A" value={kekalText(Number(k.kekal), Number(k.tova))} href={pl({ tov: "A", grade: "A" })}
                  sub={<>{k.kekal} / {k.tova} pelajar TOV A · <Link href={pl({ tov: "A", grade: NOT_A })} className="no-print text-kred-600 hover:underline">tidak kekal</Link></>} />
              </div>

              <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
                <Card title="Taburan gred mengikut subjek" hint="Peratus pelajar bagi setiap gred. Tekan bahagian bar untuk senarai pelajar.">
                  <GradeSpread param="grade" rows={subjects.map((s) => ({ label: lbl(s), total: s.n, counts: s.grades ?? {}, link: pl({ sub: s.subject, p: s.aliran_label }) }))} />
                </Card>
                <Card title="Prestasi subjek" hint="Min NG berbanding BMKPM; capai sasaran dan Kekal A (pelajar TOV A yang kekal A). Tekan subjek untuk analisis kelas di halaman Unit (unit anda).">
                  <div className="-mx-5 divide-y divide-line">
                    {subjects.map((s) => {
                      const diff = s.bmkpm === null ? null : Number(s.ng) - Number(s.bmkpm);
                      const u = unitOf(s.subject);
                      const row = (
                        <>
                          <span><span className="font-semibold text-navy-900">{s.subject}</span> <span className="text-xs text-muted">{SISTEM[s.aliran_label]} · {s.n} pelajar</span></span>
                          <span className="text-right tabular-nums"><span className="font-semibold">{fmt.n2(s.ng)}</span>
                            <span className={`ml-1 text-xs ${diff === null ? "text-muted" : diff >= 0 ? "pos" : "neg"}`}>{diff === null ? "" : `${fmt.sign(diff)} BMKPM`}</span></span>
                          <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted">capai sasaran {fmt.n0(s.pct_etr)}%<br />kekal A {kekalText(s.kekal, s.tova)}</span>
                        </>
                      );
                      const cls = "grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-2.5 text-sm";
                      return u && myUnits.includes(u) ? (
                        <Link key={s.aliran_label + s.subject} className={`${cls} hover:bg-navy-50`}
                          href={`/unit?${new URLSearchParams({ session, t: String(t), u, sub: s.subject, sis: s.aliran_label })}`}>{row}</Link>
                      ) : <div key={s.aliran_label + s.subject} className={cls}>{row}</div>;
                    })}
                  </div>
                </Card>
              </div>
              <Card className="mt-6" title="Band lonjakan mengikut subjek" hint="Peratus pelajar mengikut band lonjakan (NG PSPM − NG TOV). Tekan bahagian bar untuk senarai pelajar.">
                <BandSpread rows={subjects.filter((s) => s.bands).map((s) => ({ label: lbl(s), counts: s.bands ?? {}, link: pl({ sub: s.subject, p: s.aliran_label }) }))} />
              </Card>
            </>
          )}
          <p className="mt-6 text-xs text-muted">NG = nilai gred (A = 4.00). TOV Sem I / III = gred SPM (Sains) atau Diagnostik 1 (Perakaunan, Sains Komputer, SC/DC); TOV Sem II / IV = gred PSPM I / III. Sasaran = satu gred di atas TOV. Lonjakan = NG PSPM − NG TOV.</p>
        </>
      )}
    </>
  );
}
