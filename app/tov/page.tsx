import Link from "next/link";
import { requireUser, pageSession } from "@/lib/session";
import { q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { unitChoices } from "@/lib/unit";
import { loadTov } from "@/lib/tov";
import { PageHeader, Stat, Card, Empty, Filters, MultiSelect, fmt } from "@/components/ui";
import { pick } from "@/lib/multi";
import { GradeSpread } from "@/components/charts";
import { listHref } from "@/lib/links";
import { MeanChart } from "@/components/MeanChart";
import { GradeStatus, ViewToggle } from "@/components/GradeStatus";

export const dynamic = "force-dynamic";
export const metadata = { title: "TOV" };

type Search = { session?: string; t?: string; sis?: string; jur?: string; u?: string; v?: string; class?: string; sub?: string };
const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
/** Where each TOV comes from, in the order shown. */
const SOURCES = [
  { key: "SPM", label: "SPM", color: "#3b47b0" },
  { key: "Diagnostik 1", label: "Diagnostik 1", color: "#c99000" },
  { key: "PSPM 1", label: "PSPM I / III", color: "#2a9d8f" },
  { key: "Tiada", label: "Tiada TOV", color: "#e0242b" },
];

/** Starting grades (TOV) of a semester: by subject, source, jurusan, sistem and aliran. Works before PSPM is out. */
/** TOV B- and below (NG ≤ 2.67) */
const LOW_TOV = "B-,C+,C,C-,D+,D,F";

export default async function TovPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions } = await sessionMeta(session);
  const terms = (await q<{ term: number }>(`select distinct term from enrolment where session = $1 order by 1`, [session])).map((r) => r.term);
  // Default: Sem I / III (the starting point); Sem II / IV only when picked
  const t = terms.includes(Number(sp.t)) ? Number(sp.t) : (terms.includes(1) ? 1 : (terms[0] ?? 1));
  const units = (await q<{ code: string }>(`select distinct unit code from subject where counted and unit is not null order by 1`)).map((r) => r.code);
  const scope = {
    session, term: t,
    sis: pick(sp.sis, SISTEM_ORDER), jur: pick(sp.jur, JURUSAN_ORDER), unit: pick(sp.u, units),
  };
  const view = sp.v === "status" ? "status" : "analisis";
  const sem0 = t === 1 ? "Sem I / III" : "Sem II / IV";
  const qs = (x: Record<string, string>) => `/tov?${new URLSearchParams(Object.entries({ session, t: String(t), sis: scope.sis, jur: scope.jur, u: scope.unit,
    v: view === "status" ? "status" : "", class: sp.class ?? "", sub: sp.sub ?? "", ...x }).filter(([, v]) => v))}`;
  const head = (
    <>
      <PageHeader title="Analisis TOV"
        sub={view === "status" ? <>Status TOV bagi {sem0}: kelas, subjek, pensyarah dan pelajar yang belum ada TOV (SPM, Diagnostik 1 atau PSPM I / III).</> : <>Titik mula pelajar bagi {sem0}: gred SPM, Diagnostik 1 atau PSPM I / III mengikut subjek dan jurusan. Sasaran = satu gred di atas TOV.</>}>
        <Filters>
          {view === "status" && <input type="hidden" name="v" value="status" />}
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="t" defaultValue={String(t)} className="input">
            {[1, 2].filter((x) => terms.includes(x)).map((x) => <option key={x} value={x}>TOV Sem {x === 1 ? "I / III" : "II / IV"}</option>)}
          </select>
          <MultiSelect name="sis" value={scope.sis} all="Semua sistem" label="Sistem" options={SISTEM_ORDER.map((x) => ({ value: x, label: SISTEM[x] }))} />
          <MultiSelect name="jur" value={scope.jur} all="Semua jurusan" label="Jurusan" options={JURUSAN_ORDER.map((x) => ({ value: x, label: jur(x) }))} />
          <MultiSelect name="u" value={scope.unit} all="Semua unit" label="Unit" options={units.map((x) => ({ value: x, label: title(x) }))} />
        </Filters>
      </PageHeader>
      <ViewToggle a={qs({ v: "", class: "", sub: "" })} b={qs({ v: "status", class: "", sub: "" })} on={view} />
    </>
  );
  if (view === "status")
    return <>{head}<GradeStatus kind="tov" user={user} session={session} term={t} sis={scope.sis} jur={scope.jur} unit={scope.unit}
      cls={sp.class ?? ""} sub={sp.sub ?? ""} href={qs} /></>;

  const [{ k, subjects, aliran, cells }, myUnits] = await Promise.all([loadTov(scope), unitChoices(user)]);
  // "Lihat pelajar": the students behind a figure, with this page's filters (roster of the semester, PSPM or not)
  const tl = (x: Parameters<typeof listHref>[0]) => listHref({ session, t, src: "tov", p: scope.sis, jur: scope.jur, unit: scope.unit, ...x });
  const lbl = (s: { subject: string; aliran_label: string }) => `${s.subject} ${SISTEM[s.aliran_label] ?? s.aliran_label}`;
  const sem = t === 1 ? "Sem I / III" : "Sem II / IV";
  const vals = cells.filter((c) => c.n > 0 && c.ng !== null).map((c) => Number(c.ng));
  const domain: [number, number] = [vals.length ? Math.max(0, Math.floor((Math.min(...vals) - 0.1) * 4) / 4) : 2, 4];
  const pct = (v: string | null) => (v === null ? "—" : `${fmt.n0(v)}%`);

  return (
    <>
      {head}

      {!k.n ? <Empty>Tiada data TOV untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Pelajar" value={k.students} sub={`${k.n} subjek pelajar`} href={tl({})} />
            <Stat label="Min NG TOV" value={fmt.n2(k.ng)} sub={sem} />
            <Stat label="TOV gred A" value={fmt.pct(k.pct_a)} sub="daripada yang ada TOV" href={tl({ tov: "A" })} />
            <Stat label="A dan A-" value={fmt.pct(k.pct_am)} sub="NG ≥ 3.67" href={tl({ tov: "A,A-" })} />
            <Stat label="B- ke bawah" value={fmt.pct(k.pct_low)} sub="NG ≤ 2.67" href={tl({ tov: LOW_TOV })} />
            <Stat label="Tiada TOV" value={k.no_tov} tone={k.no_tov ? "neg" : undefined} sub="tiada sasaran dan lonjakan" href={k.no_tov ? tl({ notov: 1 }) : undefined} />
          </div>

          <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.3fr_1fr]">
            <Card title="Taburan gred TOV mengikut subjek" hint="Peratus pelajar yang ada TOV bagi setiap gred. Tekan bahagian bar untuk senarai pelajar.">
              <GradeSpread param="tov" rows={subjects.map((s) => ({ label: lbl(s), total: s.n - s.no_tov, counts: s.grades ?? {}, link: tl({ sub: s.subject, p: s.aliran_label }) }))} />
            </Card>
            <Card title="TOV setiap subjek" hint="Min NG TOV dan peratus A dan A-. Tekan subjek untuk halaman Unit (unit anda).">
              <div className="-mx-5 divide-y divide-line">
                {subjects.map((s) => {
                  const row = (
                    <>
                      <span><span className="font-semibold text-navy-900">{s.subject}</span> <span className="text-xs text-muted">{SISTEM[s.aliran_label]} · {s.n} pelajar</span></span>
                      <span className="text-right font-semibold tabular-nums">{fmt.n2(s.ng)}</span>
                      <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted">A, A- {pct(s.pct_am)}{s.no_tov ? <span className="neg"> · {s.no_tov} tiada</span> : ""}</span>
                    </>
                  );
                  const cls = "grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-2.5 text-sm";
                  return myUnits.includes(s.unit) ? (
                    <Link key={s.aliran_label + s.subject} className={`${cls} hover:bg-navy-50`}
                      href={`/unit?${new URLSearchParams({ session, t: String(t), u: s.unit, sub: s.subject, sis: s.aliran_label })}`}>{row}</Link>
                  ) : <div key={s.aliran_label + s.subject} className={cls}>{row}</div>;
                })}
              </div>
            </Card>
          </div>

          <div className="mt-6 grid items-start gap-6 xl:grid-cols-2">
            <MeanChart title="Min NG TOV mengikut jurusan dan sistem" cells={cells} domain={domain}
              hint="" />
            <Card title="Sumber TOV" hint={t === 1 ? "Sem I / III: SPM bagi subjek sains, Diagnostik 1 bagi Perakaunan, Sains Komputer dan SC/DC." : "Sem II / IV: gred PSPM I / III subjek yang sama."}>
              <GradeSpread rows={subjects.map((s) => ({ label: lbl(s), total: s.n, counts: s.sources ?? {} }))}
                cats={SOURCES.filter((c) => subjects.some((s) => s.sources?.[c.key])).map((c) => ({ key: c.key, label: c.label, color: c.color }))} />
            </Card>
          </div>

          <Card className="mt-6" title="Mengikut aliran" hint={`TOV setiap aliran, ${sem}. Peratus dikira daripada pelajar yang ada TOV.`}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Aliran</th><th>Sistem</th><th className="num">Pelajar</th><th className="num">Min NG TOV</th><th className="num">TOV A</th>
                  <th className="num">A dan A-</th><th className="num">B- ke bawah</th><th className="num">Tiada TOV</th></tr></thead>
                <tbody>{aliran.map((a) => (
                  <tr key={a.aliran}>
                    <td><span className="font-semibold text-navy-900">{a.aliran}</span> <span className="text-xs text-muted">{jur(a.jurusan)}</span></td>
                    <td className="whitespace-nowrap text-muted">{SISTEM[a.label]}</td>
                    <td className="num">{a.students}</td><td className="num font-semibold">{fmt.n2(a.ng)}</td>
                    <td className="num">{pct(a.pct_a)}</td><td className="num">{pct(a.pct_am)}</td><td className="num">{pct(a.pct_low)}</td>
                    <td className={`num ${a.no_tov ? "neg font-semibold" : "text-muted"}`}>{a.no_tov}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          <p className="mt-6 text-xs text-muted">TOV Sem I / III = gred SPM (Sains Hayat, Fizikal, Teknologi: Biologi, Kimia, Fizik, Matematik Tambahan) atau Diagnostik 1 (Perakaunan, Sains Komputer, SC/DC); TOV Sem II / IV = gred PSPM I / III subjek yang sama. Pelajar tanpa gred dari sumber itu ditanda Tiada TOV.</p>
        </>
      )}
    </>
  );
}
