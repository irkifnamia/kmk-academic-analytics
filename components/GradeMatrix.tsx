import { GRADES } from "./palette";

export type MatrixCell = { tov: string | null; grade: string; n: number; labels?: string[] };

const NO_TOV = "—";
const idx = (g: string) => GRADES.indexOf(g);

/** Contiguous grade range covering every grade used (TOV or PSPM) across all the given matrices, so both semesters share one axis. */
export function matrixAxis(sets: MatrixCell[][]): string[] {
  const used = sets.flat().flatMap((c) => [c.tov, c.grade]).filter((g): g is string => !!g && idx(g) >= 0).map(idx);
  if (!used.length) return [];
  return GRADES.slice(Math.min(...used), Math.max(...used) + 1);
}

/**
 * TOV × PSPM grade matrix. Rows = TOV grade, columns = actual PSPM grade.
 * Outlined diagonal = same grade; left of it (better than TOV) is navy, right of it (worse) is red.
 * When cells carry labels (e.g. subject codes on a student profile) they are shown instead of counts.
 */
export type MatrixPick = { tov: string | null; grade: string };

export function GradeMatrix({ cells, axis, title, onPick, picked, rowPct, unit }: {
  cells: MatrixCell[]; axis: string[]; title: string;
  /** Also show each cell as a % of its TOV row (GLAM tab) */
  rowPct?: boolean;
  /** What a count counts (default: "pelajar", or "subjek" when cells carry labels) */
  unit?: string;
  /** When given, each non-empty cell is a button that reports its TOV and PSPM grade (TOV null = no TOV) */
  onPick?: (p: MatrixPick) => void; picked?: MatrixPick | null;
}) {
  const hasNoTov = cells.some((c) => !c.tov);
  const rows = [...axis, ...(hasNoTov ? [NO_TOV] : [])];
  const at = (r: string, g: string) => cells.filter((c) => (c.tov ?? NO_TOV) === r && c.grade === g);
  const sum = (cs: MatrixCell[]) => cs.reduce((a, c) => a + c.n, 0);
  const total = sum(cells);
  const max = Math.max(1, ...rows.flatMap((r) => axis.map((g) => sum(at(r, g)))));

  let up = 0, same = 0, down = 0, etr = 0, withTov = 0;
  for (const c of cells) {
    if (!c.tov || idx(c.tov) < 0) continue;
    withTov += c.n;
    const d = idx(c.tov) - idx(c.grade); // > 0 = better than TOV
    if (d > 0) up += c.n; else if (d === 0) same += c.n; else down += c.n;
    if (d >= 1 || idx(c.tov) === 0 && d === 0) etr += c.n; // Sasaran = one grade above TOV (A stays A)
  }
  const pct = (n: number) => (withTov ? `${Math.round((100 * n) / withTov)}%` : "—");
  const on = (r: string, g: string) => !!picked && (picked.tov ?? NO_TOV) === r && picked.grade === g;

  const shade = (r: string, g: string, n: number) => {
    if (!n) return undefined;
    const a = 0.12 + 0.6 * (n / max);
    if (r === NO_TOV) return `rgba(93,100,130,${a * 0.6})`;
    const d = idx(r) - idx(g);
    if (d > 0) return `rgba(59,71,176,${a})`;
    if (d < 0) return `rgba(224,36,43,${a})`;
    return `rgba(195,199,214,${0.35 + 0.65 * (n / max)})`;
  };

  return (
    <div className="break-inside-avoid">
      <p className="mb-2 text-sm font-semibold text-navy-900">{title} <span className="text-xs font-normal text-muted">· {total} {unit ?? (cells.some((c) => c.labels) ? "subjek" : "pelajar")}</span></p>
      {!total ? <p className="rounded-lg bg-paper p-4 text-center text-xs text-muted">Belum ada keputusan.</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-[11px] tabular-nums print:text-[9px]">
              <thead>
                <tr>
                  <th />
                  <th colSpan={axis.length} className="rounded-md bg-kgold/25 py-0.5 text-[10px] font-bold text-navy-900">Gred PSPM →</th>
                  <th />
                </tr>
                <tr>
                  <th className="whitespace-nowrap px-1 py-1 text-left align-bottom"><span className="inline-block rounded bg-navy-100 px-1 py-0.5 text-[10px] font-bold text-navy-900">Gred TOV ↓</span></th>
                  {axis.map((g) => <th key={g} className="min-w-7 px-0.5 py-1 font-bold text-navy-900">{g}</th>)}
                  <th className="whitespace-nowrap px-1 py-1 text-[9px] font-semibold leading-tight text-muted">Jum<br />TOV</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const rowCells = axis.map((g) => at(r, g));
                  const rowN = sum(rowCells.flat());
                  if (r === NO_TOV && !rowN) return null;
                  return (
                    <tr key={r}>
                      <th className="whitespace-nowrap px-1 py-0.5 text-left font-bold text-navy-900"><span className="mr-0.5 text-[9px] font-medium text-muted">TOV</span>{r === NO_TOV ? "Tiada" : r}</th>
                      {rowCells.map((cs, i) => {
                        const g = axis[i], n = sum(cs), labels = cs.flatMap((c) => c.labels ?? []);
                        const strong = n / max > 0.55 && (r === NO_TOV || idx(r) !== idx(g));
                        return (
                          <td key={g} className={`border border-white px-0.5 py-1 ${r === g ? "outline outline-1 -outline-offset-1 outline-navy-900/30" : ""}`}
                            style={{ background: shade(r, g, n) ?? "#f6f7fb", color: strong ? "#fff" : "#1a1f3d" }}>
                            {n ? (labels.length ? <span className="text-[9px] font-semibold leading-tight">{labels.join(" ")}</span>
                              : onPick ? (
                                <button type="button" onClick={() => onPick({ tov: r === NO_TOV ? null : r, grade: g })}
                                  aria-pressed={on(r, g)} title={`Tapis senarai: TOV ${r === NO_TOV ? "tiada" : r}, PSPM ${g}`}
                                  className={`block w-full rounded-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 ${on(r, g) ? "ring-2 ring-kgold ring-offset-1 print:ring-0 print:ring-offset-0" : ""}`}>{n}</button>
                              ) : rowPct ? <span className="block leading-tight">{n}<span className="block text-[9px] font-normal opacity-80">{Math.round((100 * n) / rowN)}%</span></span> : n) : ""}
                          </td>
                        );
                      })}
                      <td className="px-1 py-0.5 font-semibold text-muted">{rowN || ""}</td>
                    </tr>
                  );
                })}
                <tr>
                  <th className="whitespace-nowrap px-1 py-0.5 text-left text-[9px] font-semibold leading-tight text-muted">Jum PSPM</th>
                  {axis.map((g) => { const n = sum(cells.filter((c) => c.grade === g)); return <td key={g} className="px-0.5 py-0.5 font-semibold text-muted">{n || ""}</td>; })}
                  <td className="px-1 py-0.5 font-bold text-navy-900">{total}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted print:text-[9px]">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "rgba(59,71,176,.6)" }} />Naik {up} ({pct(up)})</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#c3c7d6" }} />Sama {same} ({pct(same)})</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "rgba(224,36,43,.6)" }} />Turun {down} ({pct(down)})</span>
            <span>· Capai sasaran {pct(etr)}</span>
          </div>
        </>
      )}
    </div>
  );
}
