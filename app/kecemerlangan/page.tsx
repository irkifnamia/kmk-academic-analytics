import Link from "next/link";
import { requireUser, currentSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER } from "@/lib/awards";
import { loadPupils, applyFilter, parseFilter, cmpKey, sistemName, unitChoices, effectiveUnits, seenResults, namedList, namedNear, gabLabel, type Shown, type Subj, type Filter } from "@/lib/excellence";
import { PageHeader, Card, Stat, Filters, Empty, Restricted, ScopeNote, fmt } from "@/components/ui";
import { GroupedBars } from "@/components/charts";
import { PROG_COLOR, GRADE_COLOR } from "@/components/palette";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kecemerlangan" };
type Search = { session?: string; t?: string; sis?: string; combo?: string; cls?: string; basis?: string; nmsub?: string; jab?: string; unit?: string; jur?: string };

const LIGHT = new Set(["B", "B-", "B+"]);
const SHOW = 300;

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
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const f: Filter = parseFilter(sp as Record<string, string | undefined>);
  const [all, viewer, seen] = await Promise.all([loadPupils(session, term), boardUnits(user, "kecemerlangan"), seenResults(session, term, user)]);
  const choices = await unitChoices(viewer);
  const jabatans = [...new Set(choices.map((c) => c.jabatan).filter((j): j is string => !!j))];
  if (f.jab && !jabatans.includes(f.jab)) f.jab = "";
  const unitOpts = choices.filter((c) => !f.jab || c.jabatan === f.jab).map((c) => c.code);
  if (f.unit && !unitOpts.includes(f.unit)) f.unit = "";
  const jurusans = [...new Set(all.map((p) => p.jurusan).filter((j): j is string => !!j))].sort();
  if (f.jur && !jurusans.includes(f.jur)) f.jur = "";
  const units = effectiveUnits(viewer, f, choices);
  const sistems = SISTEM_ORDER.filter((s) => all.some((p) => p.aliran_label === s));
  const classes = [...new Set(applyFilter(all, { ...f, cls: "", combo: "" }, units).base.map((p) => p.class))].sort();
  if (f.cls && !classes.includes(f.cls)) f.cls = "";
  const { base, list, near, nearShown } = applyFilter(all, f, units);
  // Counts and charts use everyone; named rows show only the results this viewer may see (lib/excellence.ts namedList)
  const named = namedList(list, f, seen);
  const nearNamed = namedNear(nearShown, seen);

  const qs = (p: Partial<Filter & { t: string; session: string }>, hash = "") => {
    const v = { session, t: String(term), ...f, ...p } as Record<string, string>;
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
    ...Object.fromEntries((f.sis ? [f.sis] : sistems).map((s) => [s, base.filter((p) => p.aliran_label === s && p.subjects.filter((x) => x.grade === "A").length === k).length])),
  }));

  // Near miss: which subject is not A, and its grade
  const bySub = new Map<string, Map<string, number>>();
  for (const { miss } of near) {
    const g = (f.basis === "tov" ? miss.tov : miss.grade) ?? "?";
    const m = bySub.get(miss.subject) ?? new Map<string, number>();
    m.set(g, (m.get(g) ?? 0) + 1); bySub.set(miss.subject, m);
  }
  const subRows = [...bySub.entries()].map(([subject, m]) => ({ subject, m, n: [...m.values()].reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
  const maxSub = Math.max(1, ...subRows.map((r) => r.n));
  const usedGrades = ["A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"].filter((g) => subRows.some((r) => r.m.has(g)));
  const basisLabel = f.basis === "tov" ? "TOV" : "PSPM";
  const exam = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";

  return (
    <>
      <PageHeader title="Kecemerlangan"
        sub={<>Rujukan JK Kecemerlangan untuk merancang program pelajar cemerlang. Keputusan empat subjek setiap pelajar, {exam}.{units && <> Skop unit <b>{units.join(", ")}</b>: pelajar yang mengambil subjek unit ini; near miss bagi subjek unit ini sahaja.</>}</>}>
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <select name="sis" defaultValue={f.sis} className="input">
            <option value="">Semua sistem</option>{sistems.map((s) => <option key={s} value={s}>{SISTEM[s]}</option>)}
          </select>
          {jabatans.length > 1 && <select name="jab" defaultValue={f.jab} className="input">
            <option value="">Semua jabatan</option>{jabatans.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>}
          {unitOpts.length > 1 && <select name="unit" defaultValue={f.unit} className="input">
            <option value="">Semua unit</option>{unitOpts.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>}
          <select name="jur" defaultValue={f.jur} className="input">
            <option value="">Semua jurusan</option>{jurusans.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
          <select name="cls" defaultValue={f.cls} className="input">
            <option value="">Semua kelas</option>{classes.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input type="hidden" name="basis" value={f.basis} />
        </Filters>
      </PageHeader>

      {!base.length ? <Empty>Tiada keputusan PSPM untuk pilihan ini.</Empty> : (
        <>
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
              <GroupedBars int rows={aRows} series={(f.sis ? [f.sis] : sistems).map((s) => ({ key: s, label: SISTEM[s], color: PROG_COLOR[s] }))} />
            </Card>
          </div>

          <Card className="mt-6" title="Near miss: 3A + 1 subjek bukan A"
            hint={<>Pelajar dengan tepat 3 subjek A dan 1 subjek bukan A berdasarkan <b>{basisLabel}</b>. Klik subjek untuk tapis senarai.</>}
>
            <div id="nearmiss" className="scroll-mt-24" />
            <div className="mb-4 flex flex-wrap items-center gap-2"><span className="text-sm text-muted">Asas:</span>
              <div className="no-print inline-grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm">
                {(["tov", "pspm"] as const).map((b) => (
                  <Link key={b} href={qs({ basis: b, nmsub: "" }, "#nearmiss")} scroll={false}
                    className={`rounded-lg px-3 py-1 text-center font-medium ${f.basis === b ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{b === "tov" ? "TOV" : "PSPM"}</Link>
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
                    <Link key={r.subject} href={qs({ nmsub: r.subject === f.nmsub ? "" : r.subject }, "#nearmiss")} scroll={false}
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
          </Card>

          <Card className="mt-6" title={f.combo ? `Pelajar ${f.combo}` : "Semua pelajar"}
            hint={<>Disusun ikut gabungan gred, kemudian PNGS. Kod di bawah gred ialah pensyarah subjek itu.{f.combo && <> <Link href={qs({ combo: "" }, "#senarai")} scroll={false} className="font-medium text-navy-700 underline">Papar semua</Link></>}</>}
            action={<Downloads href={dl("all")} />}>
            <div id="senarai" className="scroll-mt-24" />
            {seen && (
              <ScopeNote className="mb-3">
                Gred semua subjek dipaparkan bagi pelajar kelas anda. Bagi pelajar lain, hanya subjek unit anda dan kategori gabungan (4A, 3A near miss, lain-lain) dipaparkan.
                {named.unnamed > 0 && <> {named.unnamed} pelajar lain dengan gabungan ini tidak dinamakan kerana gabungan penuh mereka mendedahkan gred subjek lain.</>}
              </ScopeNote>
            )}
            <div className="-mx-5 overflow-x-auto sm:mx-0">
              <table className="tbl text-sm">
                <thead><tr>
                  <th className="num">#</th><th className="text-left">Pelajar</th><th className="text-left">Kelas</th><th className="text-left">Gabungan</th><th className="num">PNGS</th>
                  <th className="text-left" colSpan={4}>Gred subjek · pensyarah</th>
                </tr></thead>
                <tbody>
                  {named.rows.slice(0, SHOW).map((p, i) => (
                    <tr key={p.matric}>
                      <td className="num text-muted">{i + 1}</td>
                      <td className="text-left"><Link href={`/students/${p.matric}`} className="font-medium text-navy-900 hover:underline">{p.name}</Link><p className="text-[11px] text-muted">{p.matric}</p></td>
                      <td className="text-left whitespace-nowrap">{p.class}<p className="text-[11px] text-muted">{sistemName(p.aliran_label)}</p></td>
                      <td className="text-left whitespace-nowrap">{p.full ? <ComboChips combo={p.combo} /> : <span className="text-xs font-semibold text-navy-900">{gabLabel(p)}</span>}</td>
                      <td className="num">{fmt.n2(p.pngs)}</td>
                      <SubjectCells p={p} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {named.rows.length > SHOW && <p className="hint mt-3">Memaparkan {SHOW} daripada {named.rows.length} pelajar. Pilih gabungan, sistem atau kelas, atau muat turun untuk senarai penuh.</p>}
          </Card>
        </>
      )}
    </>
  );
}

function NearTable({ items, basis }: { items: { p: Shown; miss: Subj }[]; basis: "tov" | "pspm" }) {
  return (
    <div className="-mx-5 mt-2 overflow-x-auto sm:mx-0">
      <table className="tbl text-sm">
        <thead><tr>
          <th className="text-left">Pelajar</th><th className="text-left">Kelas</th><th className="text-left">Subjek bukan A</th>
          <th className="text-center">TOV</th><th className="text-center">PSPM</th><th className="text-left">Pensyarah subjek</th>
          <th className="text-left" colSpan={4}>Semua subjek (gred PSPM)</th>
        </tr></thead>
        <tbody>
          {items.slice(0, SHOW).map(({ p, miss }) => (
            <tr key={p.matric}>
              <td className="text-left"><Link href={`/students/${p.matric}`} className="font-medium text-navy-900 hover:underline">{p.name}</Link><p className="text-[11px] text-muted">{p.matric}</p></td>
              <td className="text-left whitespace-nowrap">{p.class}<p className="text-[11px] text-muted">{sistemName(p.aliran_label)}</p></td>
              <td className="text-left font-semibold text-navy-900">{miss.subject}</td>
              <td className="text-center"><Chip g={miss.tov} /></td>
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
