import Link from "next/link";
import { Card, Stat, Empty, ScopeNote, fmt } from "@/components/ui";
import { GroupedBars, TrendLines } from "@/components/charts";
import { GradeMatrix, matrixAxis } from "@/components/GradeMatrix";
import { GRADE_COLOR } from "@/components/palette";
import { matrixCells, moveOf, pctOf, MOVE_LABEL, type GlamAnalysis, type GlamEntry, type GroupStats, type GlamPair, type Move } from "@/lib/glam";
import { sistemName } from "@/lib/excellence";

const SHOW = 300;
const LIGHT = new Set(["B", "B-", "B+"]);
const C_GLAM = "#3b47b0", C_NON = "#b9bed3";

function Chip({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return (
    <span className="inline-grid h-6 min-w-8 place-items-center rounded-md px-1.5 text-xs font-bold"
      style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: LIGHT.has(g) ? "#1a1f3d" : "#fff" }}>{g}</span>
  );
}
function Mark({ g, mark }: { g: string | null; mark: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><Chip g={g} />{mark !== null && <span className="text-[11px] text-muted">{Math.round(Number(mark))}</span>}</span>;
}

const pct = (k: number, n: number) => fmt.pct(pctOf(k, n));
const naikPct = (s: GroupStats) => pctOf(s.naik, s.withTov);
const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
/** A signed difference in percentage points */
const pts = (v: number | null) => (v === null ? "—" : `${v > 0.05 ? "+" : v < -0.05 ? "−" : "±"}${Math.abs(v).toFixed(1)} mata`);

function Downloads({ href }: { href: (fmt: string) => string }) {
  return (
    <div className="no-print flex flex-wrap gap-1.5">
      {[["csv", "CSV"], ["xlsx", "Excel"]].map(([f, label]) => (
        <a key={f} href={href(f)} className="btn-ghost py-1 text-xs">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>
          {label}
        </a>
      ))}
    </div>
  );
}

/** One GLAM / bukan GLAM pair of cells for the comparison tables. */
function PairCells({ r, full }: { r: GlamPair; full?: boolean }) {
  const d = diff(r.glam.lonjakan, r.non.lonjakan);
  return (
    <>
      <td className="num font-semibold text-navy-900">{r.glam.n}</td>
      <td className="num">{fmt.pct(naikPct(r.glam))}</td>
      {full && <><td className="num">{pct(r.glam.sama, r.glam.withTov)}</td><td className="num">{pct(r.glam.turun, r.glam.withTov)}</td></>}
      <td className={`num ${fmt.tone(r.glam.lonjakan)}`}>{fmt.sign(r.glam.lonjakan)}</td>
      {full && <td className="num">{pct(r.glam.etr, r.glam.withTov)}</td>}
      <td className="num">{pct(r.glam.a, r.glam.n)}</td>
      <td className="num border-l border-line text-muted">{r.non.n || "—"}</td>
      <td className="num text-muted">{fmt.pct(naikPct(r.non))}</td>
      <td className="num text-muted">{fmt.sign(r.non.lonjakan)}</td>
      <td className="num text-muted">{r.non.n ? pct(r.non.a, r.non.n) : "—"}</td>
      <td className={`num border-l border-line ${fmt.tone(d)}`}>{fmt.sign(d)}</td>
    </>
  );
}
function PairHead({ first, full }: { first: string; full?: boolean }) {
  return (
    <thead>
      <tr className="text-[11px]">
        <th />
        <th colSpan={full ? 7 : 4} className="text-center text-navy-900">Peserta GLAM</th>
        <th colSpan={4} className="border-l border-line text-center text-muted">Bukan GLAM (subjek sama)</th>
        <th className="border-l border-line" />
      </tr>
      <tr>
        <th className="text-left">{first}</th>
        <th className="num">Bil.</th><th className="num">Naik</th>
        {full && <><th className="num">Sama</th><th className="num">Turun</th></>}
        <th className="num">Lonjakan</th>{full && <th className="num">Capai sasaran</th>}<th className="num">% A</th>
        <th className="num border-l border-line">Bil.</th><th className="num">Naik</th><th className="num">Lonjakan</th><th className="num">% A</th>
        <th className="num border-l border-line">Beza lonjakan</th>
      </tr>
    </thead>
  );
}

export function GlamTab({ a, named, listed, listedStudents, sub, move, href, dl, sem, canUpload }: {
  a: GlamAnalysis;
  /** GLAM entries this viewer may see by name (already narrowed to move) */
  named: GlamEntry[];
  /** rows in the participant list for this session and semester */
  listed: number;
  /** distinct students in that list */
  listedStudents: number;
  sub: string; move: string;
  href: (p: { gsub?: string; gmv?: string }, hash?: string) => string;
  dl: (fmt: string) => string;
  sem: string;
  canUpload: boolean;
}) {
  if (!listed) return (
    <Empty>Tiada senarai peserta GLAM untuk sesi ini, {sem}.{canUpload ? " Muat naik senarai di Data → Peserta GLAM." : " Admin boleh memuat naik senarai di halaman Data."}</Empty>
  );
  if (!a.subjects.length) return <Empty>Tiada peserta GLAM dalam pilihan ini.</Empty>;
  const { glam: g, non: n } = a.all;
  const mGlam = matrixCells(a.glam), mNon = matrixCells(a.non);
  const axis = matrixAxis([mGlam, mNon]);
  const hasD3 = named.some((e) => e.s.d3mark !== null);
  const steps = [["tov", "TOV"], ["d1", "D1"], ["d2", "D2"], ["d3", "D3"], ["pspm", "PSPM"]] as const;
  const journey = steps.filter(([k]) => g.steps[k] !== null || n.steps[k] !== null)
    .map(([k, label]) => ({ label, glam: g.steps[k] === null ? null : Number(g.steps[k]!.toFixed(2)), non: n.steps[k] === null ? null : Number(n.steps[k]!.toFixed(2)) }));
  const moveRows = (["naik", "sama", "turun"] as Move[]).map((m) => ({
    label: MOVE_LABEL[m], glam: Math.round(pctOf(g[m], g.withTov) ?? 0), non: Math.round(pctOf(n[m], n.withTov) ?? 0),
  }));
  const series = [{ key: "glam", label: "Peserta GLAM", color: C_GLAM }, { key: "non", label: "Bukan GLAM (subjek sama)", color: C_NON }];
  const matched = a.matched;

  return (
    <>
      <ScopeNote className="mb-4">
        Angka <b>pelajar</b> mengira setiap pelajar sekali. Angka <b>penyertaan</b> mengira seorang pelajar dalam satu subjek GLAM: pelajar yang menyertai GLAM bagi tiga subjek ialah tiga penyertaan.
        Peratus, lonjakan, matriks dan jadual dikira ikut penyertaan kerana setiap subjek ada pergerakan TOV → PSPM sendiri. Pelajar GLAM dibandingkan dengan pelajar lain yang mengambil subjek yang sama.
        Peserta GLAM biasanya bermula dengan TOV lebih rendah, jadi lihat juga <b>Beza lonjakan (TOV setara)</b>, yang membandingkan pelajar dengan subjek dan gred TOV yang sama, dan jadual Mengikut TOV.
        {" "}Senarai sesi ini: {listedStudents} pelajar ({listed} penyertaan); {a.students.glam} pelajar ({a.glam.length} penyertaan) dikira dalam pilihan ini (pelajar dengan keputusan PSPM penuh, ikut penapis halaman).
      </ScopeNote>

      <div className="no-print mb-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-muted">Subjek:</span>
        {["", ...a.subjects].map((x) => (
          <Link key={x || "all"} href={href({ gsub: x, gmv: "" })} scroll={false}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${sub === x ? "bg-navy-900 text-white" : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>{x || "Semua subjek"}</Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pelajar GLAM" value={a.students.glam} sub={`${g.n} penyertaan (pelajar × subjek) · bukan GLAM: ${a.students.nonGlam} pelajar, ${n.n} penyertaan`} />
        <Stat label="Naik gred TOV → PSPM" value={fmt.pct(naikPct(g))} sub={`Bukan GLAM ${fmt.pct(naikPct(n))}`} />
        <Stat label="Min lonjakan" value={fmt.sign(g.lonjakan)} sub={`Bukan GLAM ${fmt.sign(n.lonjakan)}`} />
        <Stat label="Beza lonjakan (TOV setara)" value={fmt.sign(matched.lonjakan)} tone={fmt.dir(matched.lonjakan) === "pos" ? "pos" : fmt.dir(matched.lonjakan) === "neg" ? "neg" : undefined}
          sub={matched.covered ? `Naik ${pts(matched.naik)} · ${matched.covered} daripada ${g.n} penyertaan dibanding` : "Tiada pelajar bukan GLAM dengan subjek dan TOV sama"} />
        <Stat label="Capai sasaran" value={pct(g.etr, g.withTov)} sub={`Bukan GLAM ${pct(n.etr, n.withTov)}`} />
        <Stat label="Gred A (PSPM)" value={pct(g.a, g.n)} sub={`${g.a} daripada ${g.n} penyertaan · bukan GLAM ${pct(n.a, n.n)}`} />
        <Stat label="Kekal A" value={g.tovA ? pct(g.kekalA, g.tovA) : "—"} sub={g.tovA ? `${g.kekalA} daripada ${g.tovA} penyertaan TOV A · bukan GLAM ${n.tovA ? pct(n.kekalA, n.tovA) : "—"}` : "Tiada peserta TOV A"} />
        <Stat label="Min PNGS pelajar GLAM" value={fmt.n2(a.students.pngsGlam)}
          sub={`Pelajar bukan GLAM ${fmt.n2(a.students.pngsOther)} · ${a.students.pngsNGlam ? pct(a.students.pngs350Glam, a.students.pngsNGlam) : "—"} pelajar GLAM ≥ 3.50`} />
      </div>

      <Card className="mt-6" title="Pergerakan gred TOV → PSPM" hint={`Setiap petak mengira penyertaan (pelajar × subjek). Baris = gred TOV, lajur = gred PSPM${sub ? ` (${sub})` : ""}. Biru = naik, kelabu = sama, merah = turun. Angka kecil = % baris TOV itu.`}>
        <div className="grid gap-6 lg:grid-cols-2">
          <GradeMatrix title={`Peserta GLAM (${a.students.glam} pelajar)`} cells={mGlam} axis={axis} rowPct unit="penyertaan" />
          <GradeMatrix title={`Bukan GLAM, subjek sama (${a.students.nonGlam} pelajar)`} cells={mNon} axis={axis} rowPct unit="penyertaan" />
        </div>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Naik, sama, turun" hint="% penyertaan (pelajar × subjek) yang ada TOV: gred PSPM berbanding TOV">
          <GroupedBars int rows={moveRows} series={series} />
        </Card>
        <Card title="Perjalanan gred" hint="Min nilai gred (NG) penyertaan di setiap peringkat: TOV, Diagnostik 1-3 (gred markah) dan PSPM">
          <TrendLines rows={journey} series={series} />
        </Card>
      </div>

      <Card className="mt-6" title="Mengikut TOV" hint="Penyertaan dengan gred TOV yang sama dibandingkan; Bil. = penyertaan. Beza lonjakan = lonjakan GLAM tolak lonjakan bukan GLAM.">
        <div className="-mx-5 overflow-x-auto sm:mx-0">
          <table className="tbl text-sm">
            <PairHead first="TOV" />
            <tbody>{a.byTov.map((r) => <tr key={r.tov}><td className="text-left"><Chip g={r.tov} /></td><PairCells r={r} /></tr>)}</tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-6" title="Mengikut subjek" hint="Bil. = pelajar dalam subjek itu (satu penyertaan setiap pelajar). Klik subjek untuk menapis halaman ini.">
        <div className="-mx-5 overflow-x-auto sm:mx-0">
          <table className="tbl text-sm">
            <PairHead first="Subjek" full />
            <tbody>{a.bySubject.map((r) => (
              <tr key={r.subject}>
                <td className="text-left"><Link href={href({ gsub: r.subject === sub ? "" : r.subject, gmv: "" })} scroll={false} className="font-semibold text-navy-900 underline-offset-2 hover:underline">{r.subject}</Link></td>
                <PairCells r={r} full />
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      {a.bySistem.length > 1 && (
        <Card className="mt-6" title="Mengikut sistem" hint="Bil. = penyertaan (pelajar × subjek)">
          <div className="-mx-5 overflow-x-auto sm:mx-0">
            <table className="tbl text-sm">
              <PairHead first="Sistem" full />
              <tbody>{a.bySistem.map((r) => <tr key={r.label}><td className="whitespace-nowrap text-left font-semibold text-navy-900">{r.name}</td><PairCells r={r} full /></tr>)}</tbody>
            </table>
          </div>
        </Card>
      )}

      <Card id="glam-senarai" className="mt-6" title="Senarai peserta GLAM"
        hint={`Satu baris bagi setiap penyertaan (pelajar × subjek): ${named.length} baris, ${new Set(named.map((e) => e.p.matric)).size} pelajar.`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-muted">TOV → PSPM:</span>
            {(["", "naik", "sama", "turun"] as const).map((m) => (
              <Link key={m || "all"} href={href({ gmv: m }, "#glam-senarai")} scroll={false}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${move === m ? "bg-navy-900 text-white" : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>{m ? MOVE_LABEL[m] : "Semua"}</Link>
            ))}
          </div>
          <Downloads href={dl} />
        </div>
        {!named.length ? <Empty>Tiada peserta untuk pilihan ini.</Empty> : (
          <div className="-mx-5 max-h-[44rem] overflow-auto sm:mx-0">
            <table className="tbl text-sm">
              <thead className="sticky top-0 z-10 bg-white"><tr>
                <th className="num">#</th><th className="text-left">Pelajar</th><th className="text-left">Kelas</th><th className="text-left">Subjek</th>
                <th className="text-center">TOV</th><th className="text-center">Sasaran</th><th className="text-left">D1</th><th className="text-left">D2</th>{hasD3 && <th className="text-left">D3</th>}
                <th className="text-center">PSPM</th><th className="num">Lonjakan</th><th className="text-left">TOV → PSPM</th>
              </tr></thead>
              <tbody>
                {named.slice(0, SHOW).map(({ p, s }, i) => {
                  const m = moveOf(s);
                  return (
                    <tr key={p.matric + s.subject}>
                      <td className="num text-muted">{i + 1}</td>
                      <td className="text-left"><Link href={`/students/${p.matric}`} className="font-medium text-navy-900 hover:underline">{p.name}</Link><p className="text-[11px] text-muted">{p.matric}</p></td>
                      <td className="whitespace-nowrap text-left">{p.class}<p className="text-[11px] text-muted">{sistemName(p.aliran_label)}</p></td>
                      <td className="text-left"><b className="text-navy-900">{s.subject}</b>{s.lecCodes && <p className="max-w-32 truncate text-[11px] text-muted" title={s.lecNames}>{s.lecCodes}</p>}</td>
                      <td className="text-center"><Chip g={s.tov} /></td>
                      <td className="text-center"><Chip g={s.etr} /></td>
                      <td className="text-left"><Mark g={s.d1} mark={s.d1mark} /></td>
                      <td className="text-left"><Mark g={s.d2} mark={s.d2mark} /></td>
                      {hasD3 && <td className="text-left"><Mark g={s.d3} mark={s.d3mark} /></td>}
                      <td className="text-center"><Chip g={s.grade} /></td>
                      <td className={`num ${s.score === null ? "text-muted" : fmt.tone(s.score)}`}>{s.score === null ? "—" : fmt.sign(s.score)}</td>
                      <td className={`text-left text-xs font-semibold ${m === "naik" ? "pos" : m === "turun" ? "neg" : "text-muted"}`}>{m ? MOVE_LABEL[m] : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {named.length > SHOW && <p className="hint mt-3">Memaparkan {SHOW} daripada {named.length}. Tapis ikut subjek, kelas atau TOV → PSPM, atau muat turun untuk senarai penuh.</p>}
          </div>
        )}
      </Card>
    </>
  );
}
