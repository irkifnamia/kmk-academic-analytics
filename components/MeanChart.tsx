import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { Card, fmt } from "./ui";
import { GroupedBars } from "./charts";
import { PROG_COLOR } from "./palette";

const ALL_COLOR = "#9aa1b9";
/** Mean NG by jurusan × sistem, with subtotals: jurusan or aliran_label null = all. */
export type Cell = { jurusan: string | null; aliran_label: string | null; ng: string | null; n: number };

/** Grouped bars: one group per jurusan (plus all jurusan), one bar per sistem (plus all sistem). */
export function MeanChart({ title, hint, cells, domain }: { title: string; hint: string; cells: Cell[]; domain: [number, number] }) {
  const sistems = SISTEM_ORDER.filter((s) => cells.some((c) => c.aliran_label === s && c.n > 0));
  const jurusans = JURUSAN_ORDER.filter((j) => cells.some((c) => c.jurusan === j && c.n > 0));
  const val = (j: string | null, s: string | null) => {
    const c = cells.find((x) => x.jurusan === j && x.aliran_label === s);
    return c && c.n > 0 && c.ng !== null ? Math.round(Number(c.ng) * 100) / 100 : null;
  };
  const groups: (string | null)[] = jurusans.length > 1 ? [null, ...jurusans] : jurusans;
  const rows = groups.map((j) => ({
    label: j ? jur(j) : "Semua",
    ...Object.fromEntries(sistems.map((s) => [s, val(j, s)])),
    // "Semua sistem" only where the group has more than one sistem (otherwise it repeats the one bar)
    ...(sistems.length > 1 ? { all: sistems.filter((x) => val(j, x) !== null).length > 1 ? val(j, null) : null } : {}),
  }));
  const series = [
    ...sistems.map((s) => ({ key: s, label: SISTEM[s], color: PROG_COLOR[s] })),
    ...(sistems.length > 1 ? [{ key: "all", label: "Semua sistem", color: ALL_COLOR }] : []),
  ];
  return (
    <Card title={title} hint={hint}>
      {!rows.length ? <p className="text-sm text-muted">Tiada data.</p> : (
        <>
          <GroupedBars rows={rows} series={series} domain={domain} tilt={rows.length > 4} />
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-medium text-navy-700">Jadual nilai</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Jurusan</th>{series.map((s) => <th key={s.key} className="num">{s.label}</th>)}</tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.label}><td className={r.label === "Semua" ? "font-semibold" : ""}>{r.label}</td>
                    {series.map((s) => <td key={s.key} className={`num ${s.key === "all" ? "font-semibold" : ""}`}>{fmt.n2((r as Record<string, unknown>)[s.key])}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
