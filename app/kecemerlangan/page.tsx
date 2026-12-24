import Link from "next/link";
import { requireUser, pageSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER } from "@/lib/awards";
import { loadPupils, applyFilter, parseFilter, cmpKey, sistemName, unitChoices, effectiveUnits, seenResults, namedList, namedNear, BASES, BASIS_LABEL, basisGrade, basisMark, type Shown, type Subj, type Filter, type Basis } from "@/lib/excellence";
import { PageHeader, Card, Stat, Filters, MultiSelect, Empty, Restricted, ScopeNote, fmt } from "@/components/ui";
import { pick, picks } from "@/lib/multi";
import { GroupedBars } from "@/components/charts";
import RankTabs from "@/components/RankTabs";
import { PROG_COLOR, GRADE_COLOR } from "@/components/palette";
import { PageTabs } from "@/components/PageTabs";
import { PngsTab } from "@/components/PngsTab";
import { loadPngsTab } from "@/lib/pngsTab";
import { listHref, type ListFilter } from "@/lib/links";
import { GlamTab } from "@/components/GlamTab";
import { loadGlam, glamAnalysis, glamNamed } from "@/lib/glam";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kecemerlangan" };
type Search = { view?: string; tab?: string; session?: string; t?: string; sis?: string; prog?: string; combo?: string; cls?: string; basis?: string; nmsub?: string; jab?: string; unit?: string; jur?: string; gsub?: string; gmv?: string };

const LIGHT = new Set(["B", "B-", "B+"]);
const SHOW = 300;
const SHOW_ALL = 100;

function Chip({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return (
    <span className="inline-grid h-6 min-w-8 place-items-center rounded-md px-1.5 text-xs font-bold"
      style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: LIGHT.has(g) ? "#1a1f3d" : "#fff" }}>{g}</span>
  );
}

/** "3A 1A-" drawn as grade chips with counts. */
function ComboChips({ combo }: { combo: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {combo.split(" ").map((part) => {
        const m = part.match(/^(\d)(.+)$/)!;
        return <span key={part} className="inline-flex items-center gap-0.5 text-xs font-semibold text-navy-900">{m[1]}<Chip g={m[2]} /></span>;
      })}
    </span>
  );
}

function SubjectCells({ p, highlight }: { p: Shown; highlight?: string }) {
  return (
    <>
      {p.subjects.map((s) => (
        <td key={s.subject} className={`text-left ${highlight === s.subject ? "bg-kred-50" : ""}`}>
          <div className="flex items-center gap-1.5">
            <span className="w-6 text-xs text-muted">{s.subject}</span>
            {s.hidden ? <span className="text-[11px] text-muted" title="Bukan subjek anda dan bukan pelajar kelas anda">tidak dipaparkan</span> : <Chip g={s.grade} />}
          </div>
          <p className="mt-0.5 max-w-36 truncate text-[11px] text-muted" title={s.lecNames}>{s.lecCodes || "—"}</p>
        </td>
      ))}
    </>
  );
}

function Downloads({ href }: { href: (fmt: string) => string }) {
  return (
    <div className="no-print flex flex-wrap gap-1.5">
      {[["csv", "CSV"], ["xlsx", "Excel"], ["pdf", "PDF"]].map(([f, label]) => (
        <a key={f} href={href(f)} {...(f === "pdf" ? { target: "_blank", rel: "noopener" } : {})} className="btn-ghost py-1 text-xs">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>
          {label}
        </a>
      ))}
    </div>
  );
}

export default async function ExcellencePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canBoard(user, "kecemerlangan"))
    return <Restricted title="Kecemerlangan" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK Kecemerlangan, pentadbir dan ketua. Minta admin melantik anda ke JK Kecemerlangan di halaman Pengguna.</Restricted>;

  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions, hasT2, hasStudentT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  // Three tabs: Gabungan gred (first, the page's own analysis), PNGS (as on the PSPM page) and GLAM (the GLAM programme's effect).
  // "tab" is taken by the student list below.
  const view = sp.view === "pngs" ? "pngs" : sp.view === "glam" ? "glam" : "gabungan";
  const f: Filter = parseFilter(sp as Record<string, string | string[] | undefined>);
  const [all, viewer, seen] = await Promise.all([loadPupils(session, term), boardUnits(user, "kecemerlangan"), seenResults(session, term, user)]);
  const choices = await unitChoices(viewer);
  const jabatans = [...new Set(choices.map((c) => c.jabatan).filter((j): j is string => !!j))];
  f.jab = pick(f.jab, jabatans);
  const unitOpts = choices.filter((c) => !f.jab || picks(f.jab).includes(c.jabatan ?? "")).map((c) => c.code);
  f.unit = pick(f.unit, unitOpts);
  const jurusans = [...new Set(all.map((p) => p.jurusan).filter((j): j is string => !!j))].sort();
  f.jur = pick(f.jur, jurusans);
  const units = effectiveUnits(viewer, f, choices);
  const programs = ["SDS", "SES"].filter((x) => all.some((p) => p.programme === x));
  f.prog = pick(f.prog, programs);
  const sistems = SISTEM_ORDER.filter((s) => all.some((p) => p.aliran_label === s) && (!f.prog || picks(f.prog).includes(s.split("-")[0])));
  const classes = [...new Set(applyFilter(all, { ...f, cls: "", combo: "" }, units).base.map((p) => p.class))].sort();
  f.cls = pick(f.cls, classes);
  const { base, list, near, nearShown } = applyFilter(all, f, units);
  // Counts and charts use everyone; named rows show only the results this viewer may see (lib/excellence.ts namedList)
  const named = namedList(list, f, seen);
  const nearNamed = namedNear(nearShown, seen);

  // GLAM tab: one subject (gsub) and, for its student list, one TOV → PSPM move (gmv)
  const glamList = view === "glam" ? await loadGlam(session, term) : null;
  const glamA = glamList ? glamAnalysis(base, glamList, units, "") : null;
  const gsub = glamA?.subjects.includes(String(sp.gsub ?? "")) ? String(sp.gsub) : "";
  const gmv = ["naik", "sama", "turun"].includes(String(sp.gmv ?? "")) ? String(sp.gmv) : "";
  const glam = glamList && gsub ? glamAnalysis(base, glamList, units, gsub) : glamA;

  const qs = (p: Partial<Filter & { t: string; session: string; tab: string; view: string; gsub: string; gmv: string }>, hash = "") => {
    const v = { session, t: String(term), ...f, view: view === "gabungan" ? "" : view, ...(view === "glam" ? { gsub, gmv } : {}), ...p } as Record<string, string>;
    return `?${new URLSearchParams(Object.fromEntries(Object.entries(v).filter(([, x]) => x))).toString()}${hash}`;
  };
  const dl = (list: "all" | "near") => (fmt: string) => fmt === "pdf"
    ? `/kecemerlangan/cetak${qs({})}&list=${list}` : `/api/kecemerlangan${qs({})}&list=${list}&format=${fmt}`;

  // Combinations, best first
  const comboMap = new Map<string, { combo: string; key: number[]; n: number }>();
  for (const p of base) {
    const c = comboMap.get(p.combo) ?? { combo: p.combo, key: p.key, n: 0 };
    c.n++; comboMap.set(p.combo, c);
  }
  const combos = [...comboMap.values()].sort((a, b) => cmpKey(a.key, b.key));
  const maxCombo = Math.max(1, ...combos.map((c) => c.n));
  const n4A = comboMap.get("4A")?.n ?? 0;

  // Number of A per student, by sistem
  const aRows = [4, 3, 2, 1, 0].map((k) => ({
    label: `${k}A`,
    ...Object.fromEntries((f.sis ? picks(f.sis) : sistems).map((s) => [s, base.filter((p) => p.aliran_label === s && p.subjects.filter((x) => x.grade === "A").length === k).length])),
  }));

  // Near miss: which subject is not A, and its grade
  const bySub = new Map<string, Map<string, number>>();
  for (const { miss } of near) {
    const g = basisGrade(miss, f.basis) ?? "?";
    const m = bySub.get(miss.subject) ?? new Map<string, number>();
    m.set(g, (m.get(g) ?? 0) + 1); bySub.set(miss.subject, m);
  }
  const subRows = [...bySub.entries()].map(([subject, m]) => ({ subject, m, n: [...m.values()].reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
  const maxSub = Math.max(1, ...subRows.map((r) => r.n));
  const usedGrades = ["A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"].filter((g) => subRows.some((r) => r.m.has(g)));
  const basisLabel = BASIS_LABEL[f.basis];
  const exam = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";

  // PNGS tab: the same students as the Gabungan gred tab (this page's filters and the viewer's scope), figures as on the PSPM page
  const stTerm = hasStudentT2 ? term : 1;
  const sem = term === 1 ? "Sem I / III" : "Sem II / IV";
  const pngsSem = term === 1 || !hasStudentT2 ? "Sem I / III" : "Sem II / IV";
  const pngs = view === "pngs" && base.length
    ? await loadPngsTab((t) => `st.session = $1 and ${t} and st.matric = any($2::text[])`, [session, base.map((p) => p.matric)], stTerm) : null;
  // "Lihat pelajar" opens the student list with the same filters (the list keeps the viewer's own scope)
  const pngsList: ListFilter = { session, t: stTerm, p: f.sis || (f.prog ? sistems.join(",") : ""), jur: f.jur, unit: units?.join(","), class: f.cls };

  return (
    <>
      <PageHeader title="Kecemerlangan"
        sub={<>Rujukan JK Kecemerlangan untuk merancang program pelajar cemerlang. Keputusan empat subjek setiap pelajar, {exam}.{units && <> Skop unit <b>{units.join(", ")}</b>: pelajar yang mengambil subjek unit ini; near miss bagi subjek unit ini sahaja.</>}</>}>
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <MultiSelect name="prog" value={f.prog} all="Semua program" label="Program" options={programs.map((p) => ({ value: p, label: p }))} />
          <MultiSelect name="sis" value={f.sis} all="Semua sistem" label="Sistem" options={sistems.map((s) => ({ value: s, label: SISTEM[s] }))} />
          {jabatans.length > 1 && <MultiSelect name="jab" value={f.jab} all="Semua jabatan" label="Jabatan" options={jabatans.map((j) => ({ value: j, label: j }))} />}
          {unitOpts.length > 1 && <MultiSelect name="unit" value={f.unit} all="Semua unit" label="Unit" options={unitOpts.map((u) => ({ value: u, label: u }))} />}
          <MultiSelect name="jur" value={f.jur} all="Semua jurusan" label="Jurusan" options={jurusans.map((j) => ({ value: j, label: j }))} />
          <MultiSelect name="cls" value={f.cls} all="Semua kelas" label="Kelas" options={classes.map((c) => ({ value: c, label: c }))} />
          <input type="hidden" name="basis" value={f.basis} />
          {view !== "gabungan" && <input type="hidden" name="view" value={view} />}
          {view === "glam" && gsub && <input type="hidden" name="gsub" value={gsub} />}
        </Filters>
      </PageHeader>

      {!base.length ? <Empty>Tiada keputusan PSPM untuk pilihan ini.</Empty> : (
        <>
          <PageTabs label="Pilih analisis Kecemerlangan" on={view} tabs={[
            { id: "gabungan", label: "Gabungan gred", href: qs({ view: "" }) },
            { id: "pngs", label: "PNGS", href: qs({ view: "pngs" }) },
            { id: "glam", label: "GLAM", href: qs({ view: "glam" }) },
          ]} />
          {view === "glam" ? (glam && glamList && (
            <GlamTab a={glam} named={glamNamed(glam.glam, seen, gmv)} listed={glamList.listed} listedStudents={glamList.listedStudents} sub={gsub} move={gmv} sem={exam}
              canUpload={user.role === "admin"}
              href={(p, hash) => qs({ view: "glam", ...p }, hash)}
              dl={(fmt) => `/api/kecemerlangan${qs({})}&list=glam&format=${fmt}`} />
          )) : view === "pngs" ? (pngs && (
            <PngsTab data={pngs} pngsSem={pngsSem} sem={sem} list={pngsList}
              binHref={(bin) => listHref({ ...pngsList, bin })}
              aliranHref={(aliran, below) => listHref({ ...pngsList, aliran, below })} />
          )) : (<>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Pelajar" value={base.length} sub={`${combos.length} gabungan gred`} />
            <Stat label="4A" value={n4A} sub={`${fmt.pct((100 * n4A) / base.length)} pelajar`} />
            <Stat label="Near miss TOV" value={applyFilter(all, { ...f, basis: "tov", combo: "", nmsub: "" }, units).near.length} sub="TOV 3A + 1 bukan A" />
            <Stat label="Near miss PSPM" value={applyFilter(all, { ...f, basis: "pspm", combo: "", nmsub: "" }, units).near.length} sub="PSPM 3A + 1 bukan A" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
            <Card title="Gabungan gred" hint="Disusun dari terbaik (4A) ke terendah. Klik gabungan untuk senarai pelajar.">
              <ol className="max-h-[26rem] divide-y divide-line/60 overflow-y-auto pr-1">
                {combos.map((c, i) => (
                  <li key={c.combo}>
                    <Link href={qs({ combo: c.combo === f.combo ? "" : c.combo }, "#senarai")} scroll={false}
                      className={`grid grid-cols-[2rem_minmax(7rem,auto)_1fr_3.5rem] items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-paper ${c.combo === f.combo ? "bg-navy-50 ring-1 ring-navy-300" : ""}`}>
                      <span className="text-right text-xs tabular-nums text-muted">{i + 1}</span>
                      <ComboChips combo={c.combo} />
                      <span className="h-2 rounded-full bg-paper"><span className="block h-full rounded-full bg-navy-600" style={{ width: `${Math.max(2, (100 * c.n) / maxCombo)}%` }} /></span>
                      <span className="text-right text-xs tabular-nums"><b className="text-navy-900">{c.n}</b> <span className="text-muted">{Math.round((100 * c.n) / base.length)}%</span></span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title="Bilangan A setiap pelajar" hint="Bilangan pelajar mengikut berapa subjek mendapat A">
              <GroupedBars int rows={aRows} series={(f.sis ? picks(f.sis) : sistems).map((s) => ({ key: s, label: SISTEM[s], color: PROG_COLOR[s] }))} />
            </Card>
          </div>

          <Card id="senarai" className="mt-6" title="Senarai pelajar">
            <RankTabs cols={2} printPrefix="" nonce={JSON.stringify(sp)} initial={sp.tab === "near" && !f.combo ? "near" : "semua"} panels={[
              { id: "semua", label: `Semua pelajar (${named.rows.length})`, content: (<>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <p className="hint max-w-2xl">{f.combo ? <>Pelajar <b className="text-navy-900">{f.combo}</b>. <Link href={qs({ combo: "" }, "#senarai")} scroll={false} className="font-medium text-navy-700 underline">Papar semua</Link>. </> : null}
                    Empat subjek setiap pelajar, disusun ikut gabungan gred PSPM kemudian PNGS. Kod di bawah subjek ialah pensyarah. 3A diserlah kuning.</p>
                  <Downloads href={dl("all")} />
                </div>
                {seen && (
                  <ScopeNote className="mb-3">
                    Gred semua subjek dipaparkan bagi pelajar kelas anda. Bagi pelajar lain, hanya subjek unit anda dan kategori 4A atau 3A dipaparkan; gabungan gred lain tidak dipaparkan.
                    {named.unnamed > 0 && <> {named.unnamed} pelajar lain dengan gabungan ini tidak dinamakan kerana gabungan penuh mereka mendedahkan gred subjek lain.</>}
                  </ScopeNote>
                )}
                <AllTable rows={named.rows.slice(0, SHOW_ALL)} />
                {named.rows.length > SHOW_ALL && <p className="hint mt-3">Memaparkan {SHOW_ALL} daripada {named.rows.length} pelajar. Tapis ikut program, sistem, jurusan, kelas atau gabungan, atau muat turun untuk senarai penuh.</p>}
              </>) },
              { id: "near", label: `Near miss (${near.length})`, content: (<>
                <p className="hint mb-3">Pelajar dengan tepat 3 subjek A dan 1 subjek bukan A berdasarkan <b>{basisLabel}</b>. Klik subjek untuk tapis senarai.</p>
            <div className="mb-4 flex flex-wrap items-center gap-2"><span className="text-sm text-muted">Asas:</span>
              <div className="no-print inline-grid grid-cols-5 rounded-xl border border-line bg-white p-1 text-sm">
                {BASES.map((b) => (
                  <Link key={b} href={qs({ basis: b, nmsub: "", tab: "near" }, "#senarai")} scroll={false}
                    className={`rounded-lg px-3 py-1 text-center font-medium ${f.basis === b ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{BASIS_LABEL[b]}</Link>
                ))}
              </div>
            </div>
            {!near.length ? <Empty>Tiada pelajar near miss berdasarkan {basisLabel}.</Empty> : (
              <>
                <p className="mb-3 text-sm"><b className="text-navy-900">{near.length}</b> pelajar. Subjek yang belum A dan gred {basisLabel} subjek itu:</p>
                <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted">
                  {usedGrades.map((g) => <span key={g} className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: GRADE_COLOR[g] }} />{g}</span>)}
                </div>
                <div className="space-y-2">
                  {subRows.map((r) => (
                    <Link key={r.subject} href={qs({ nmsub: r.subject === f.nmsub ? "" : r.subject, tab: "near" }, "#senarai")} scroll={false}
                      className={`grid grid-cols-[3rem_1fr_3rem] items-center gap-3 rounded-lg px-1.5 py-1 hover:bg-paper ${r.subject === f.nmsub ? "bg-navy-50 ring-1 ring-navy-300" : ""}`}>
                      <span className="text-sm font-semibold text-navy-900">{r.subject}</span>
                      <span className="flex h-6 overflow-hidden rounded-md" style={{ width: `${(100 * r.n) / maxSub}%` }}>
                        {usedGrades.filter((g) => r.m.has(g)).map((g) => (
                          <span key={g} title={`${g}: ${r.m.get(g)} pelajar`} className="grid place-items-center border-r border-white text-[11px] font-semibold last:border-r-0"
                            style={{ flex: r.m.get(g), background: GRADE_COLOR[g], color: LIGHT.has(g) ? "#1a1f3d" : "#fff" }}>
                            {(r.m.get(g) ?? 0) / maxSub >= 0.06 ? r.m.get(g) : ""}
                          </span>
                        ))}
                      </span>
                      <span className="text-right text-sm font-semibold tabular-nums text-navy-900">{r.n}</span>
                    </Link>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy-900">{f.nmsub ? `Subjek bukan A: ${f.nmsub}` : "Semua near miss"} <span className="font-normal text-muted">· {nearNamed.length} pelajar</span></p>
                  <Downloads href={dl("near")} />
                </div>
                <NearTable items={nearNamed} basis={f.basis} />
              </>
            )}
              </>) },
            ]} />
          </Card>
          </>)}
        </>
      )}
    </>
  );
}

function GabChip({ g, combo }: { g: "4a" | "3a" | "lain" | null; combo: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  if (g === "lain") return combo
    ? <span className="whitespace-nowrap rounded-md bg-navy-50 px-1.5 py-0.5 text-[11px] font-bold text-navy-800">{combo}</span>
    : <span className="text-muted">—</span>;
  const tone = g === "4a" ? "bg-navy-900 text-white" : "bg-kgold text-navy-950";
  return <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tone}`}>{g === "4a" ? "4A" : combo || "3A"}</span>;
}
const catOf = (grades: (string | null)[]): "4a" | "3a" | "lain" | null =>
  grades.length !== 4 || grades.some((x) => !x) ? null : grades.filter((x) => x === "A").length === 4 ? "4a" : grades.filter((x) => x === "A").length === 3 ? "3a" : "lain";

function Mark({ g, mark }: { g: string | null; mark: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><Chip g={g} />{mark !== null && <span className="text-[11px] text-muted">{Math.round(Number(mark))}</span>}</span>;
}

/** Semua pelajar: four rows per student (one per subject) with TOV, sasaran, diagnostik, PSPM, lonjakan and band, as on the Unit page. */
function AllTable({ rows }: { rows: Shown[] }) {
  // D3 column only once Diagnostik 3 marks exist
  const hasD3 = rows.some((p) => p.subjects.some((s) => s.d3mark !== null));
  return (
    <div className="-mx-5 max-h-[44rem] overflow-auto sm:mx-0">
      <table className="tbl text-sm">
        <thead className="sticky top-0 z-10 bg-white"><tr>
          <th className="num">#</th><th className="text-left">No. matrik</th><th className="text-left">Nama</th><th className="text-left">Kelas</th><th className="text-left">Jurusan</th>
          <th className="text-left">Subjek</th><th className="text-center">TOV</th><th className="text-center">Sasaran</th><th className="text-left">D1</th><th className="text-left">D2</th>{hasD3 && <th className="text-left">D3</th>}
          <th className="text-center">PSPM</th><th className="num">Lonjakan</th><th className="text-center">Band</th>
          <th className="text-left">Gabungan TOV</th><th className="text-left">Gabungan PSPM</th><th className="num">PNGS</th><th className="num">PNGK</th>
        </tr></thead>
        <tbody>
          {rows.map((p, i) => {
            const n = p.subjects.length;
            const tovCat = p.full ? catOf(p.subjects.map((s) => s.tov)) : null;
            return p.subjects.map((s, j) => (
              <tr key={p.matric + s.subject} className={j === 0 && i > 0 ? "[&>td]:border-t-2 [&>td]:border-t-navy-100" : ""}>
                {j === 0 && <>
                  <td rowSpan={n} className="num align-top text-muted">{i + 1}</td>
                  <td rowSpan={n} className="align-top whitespace-nowrap text-left text-muted">{p.matric}</td>
                  <td rowSpan={n} className="align-top text-left"><Link href={`/students/${p.matric}`} className="font-medium text-navy-900 hover:underline">{p.name}</Link></td>
                  <td rowSpan={n} className="align-top whitespace-nowrap text-left">{p.class}<p className="text-[11px] text-muted">{sistemName(p.aliran_label)}</p></td>
                  <td rowSpan={n} className="align-top text-left">{p.jurusan ?? "—"}</td>
                </>}
                <td className="whitespace-nowrap text-left"><b className="text-navy-900">{s.subject}</b>
                  {s.lecCodes && <p className="max-w-32 truncate text-[11px] text-muted" title={s.lecNames}>{s.lecCodes}</p>}</td>
                {s.hidden ? <td colSpan={hasD3 ? 8 : 7} className="text-left text-[11px] text-muted">tidak dipaparkan (bukan subjek anda dan bukan pelajar kelas anda)</td> : <>
                  <td className="text-center"><Chip g={s.tov} /></td>
                  <td className="text-center"><Chip g={s.etr} /></td>
                  <td className="text-left"><Mark g={s.d1} mark={s.d1mark} /></td>
                  <td className="text-left"><Mark g={s.d2} mark={s.d2mark} /></td>
                  {hasD3 && <td className="text-left"><Mark g={s.d3} mark={s.d3mark} /></td>}
                  <td className="text-center"><Chip g={s.grade} /></td>
                  <td className={`num ${s.score === null ? "text-muted" : fmt.tone(s.score)}`}>{s.score === null ? "—" : fmt.sign(s.score)}</td>
                  <td className="text-center">{s.band ?? "—"}</td>
                </>}
                {j === 0 && <>
                  <td rowSpan={n} className="align-top text-left"><GabChip g={p.full ? tovCat : null} combo={p.tovCombo} /></td>
                  <td rowSpan={n} className="align-top text-left"><GabChip g={p.gab} combo={p.full ? p.combo : null} /></td>
                  <td rowSpan={n} className="num align-top">{fmt.n2(p.pngs)}</td>
                  <td rowSpan={n} className="num align-top">{fmt.n2(p.pngk)}</td>
                </>}
              </tr>
            ));
          })}
        </tbody>
      </table>
    </div>
  );
}

function NearTable({ items, basis }: { items: { p: Shown; miss: Subj }[]; basis: Basis }) {
  // A diagnostik basis adds its own column (grade and mark) between TOV and PSPM
  const diag = basis === "d1" || basis === "d2" || basis === "d3";
  return (
    <div className="-mx-5 mt-2 overflow-x-auto sm:mx-0">
      <table className="tbl text-sm">
        <thead><tr>
          <th className="text-left">Pelajar</th><th className="text-left">Kelas</th><th className="text-left">Subjek bukan A</th>
          <th className="text-center">TOV</th>{diag && <th className="text-left">{BASIS_LABEL[basis]}</th>}<th className="text-center">PSPM</th><th className="text-left">Pensyarah subjek</th>
          <th className="text-left" colSpan={4}>Semua subjek (gred PSPM)</th>
        </tr></thead>
        <tbody>
          {items.slice(0, SHOW).map(({ p, miss }) => (
            <tr key={p.matric}>
              <td className="text-left"><Link href={`/students/${p.matric}`} className="font-medium text-navy-900 hover:underline">{p.name}</Link><p className="text-[11px] text-muted">{p.matric}</p></td>
              <td className="text-left whitespace-nowrap">{p.class}<p className="text-[11px] text-muted">{sistemName(p.aliran_label)}</p></td>
              <td className="text-left font-semibold text-navy-900">{miss.subject}</td>
              <td className="text-center"><Chip g={miss.tov} /></td>
              {diag && <td className="text-left"><Mark g={basisGrade(miss, basis)} mark={basisMark(miss, basis)} /></td>}
              <td className="text-center"><Chip g={miss.grade} /></td>
              <td className="text-left text-xs">{miss.lecNames || "—"}</td>
              <SubjectCells p={p} highlight={miss.subject} />
            </tr>
          ))}
        </tbody>
      </table>
      {items.length > SHOW && <p className="hint mt-3">Memaparkan {SHOW} daripada {items.length}. Muat turun untuk senarai penuh.</p>}
    </div>
  );
}
