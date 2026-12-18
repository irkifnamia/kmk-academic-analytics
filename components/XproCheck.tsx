"use client";
import { Fragment, useMemo, useState } from "react";

export type CheckRow = {
  key: string; code: string; name: string; unit: string | null; subject: string; sistem: string; sistemOrder: number;
  n: number; ng: number; bmkpm: number | null; lonjakan: number | null; band: string | null; rank: number; of: number;
  /** Sapphire rank in each jurusan, e.g. "Hayat 2/15 · Fizikal 4/10". */
  sapText: string;
  awards: Record<string, boolean>;
  classes: { class: string; n: number; ng: number; lonjakan: number | null }[];
};
type Col = { id: string; label: string; num?: boolean; get: (r: CheckRow) => number | string | null };

const sign = (v: number | null) => (v === null ? "—" : Math.round(v * 100) === 0 ? "±0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const n2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));

/**
 * JK XPRO checking table: every lecturer in scope with the figures behind each award, sortable (default: lecturer name),
 * and the classes that make up each row on tap.
 */
export function XproCheck({ rows, kinds, names, colors }: { rows: CheckRow[]; kinds: string[]; names: Record<string, string>; colors: Record<string, string> }) {
  const cols: Col[] = [
    { id: "who", label: "Pensyarah", get: (r) => r.name },
    { id: "sub", label: "Subjek", get: (r) => `${r.subject}${r.sistemOrder}` },
    { id: "n", label: "Pelajar", num: true, get: (r) => r.n },
    { id: "ng", label: "Min NG", num: true, get: (r) => r.ng },
    { id: "bm", label: "Min BMKPM", num: true, get: (r) => r.bmkpm },
    { id: "beza", label: "Beza BMKPM", num: true, get: (r) => (r.bmkpm === null ? null : r.ng - r.bmkpm) },
    { id: "lj", label: "Lonjakan", num: true, get: (r) => r.lonjakan },
    { id: "rank", label: "Kedudukan (jurusan)", get: (r) => r.rank },
  ];
  // Opens by lecturer full name (A to Z), then subject and sistem; Pensyarah and Subjek each break ties with the other.
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 }>({ id: "who", dir: 1 });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const sorted = useMemo(() => {
    const c = cols.find((x) => x.id === sort.id)!;
    const byName = (a: CheckRow, b: CheckRow) => a.name.localeCompare(b.name, "ms", { sensitivity: "base" }) || a.code.localeCompare(b.code);
    const bySub = (a: CheckRow, b: CheckRow) => a.subject.localeCompare(b.subject) || a.sistemOrder - b.sistemOrder;
    return [...rows].sort((a, b) => {
      if (sort.id === "who") return (byName(a, b) || bySub(a, b)) * sort.dir;
      if (sort.id === "sub") return (bySub(a, b) || byName(a, b)) * sort.dir;
      const x = c.get(a), y = c.get(b);
      if (x === y) return bySub(a, b) || a.rank - b.rank || byName(a, b);
      if (x === null) return 1; if (y === null) return -1;
      return (x < y ? -1 : 1) * sort.dir;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const toggle = (k: string) => setOpen((s) => { const t = new Set(s); if (t.has(k)) t.delete(k); else t.add(k); return t; });
  const head = (c: Col) => (
    <th key={c.id} className={c.num ? "num" : c.id === "who" ? "sticky left-0 z-[1] bg-[#f5f6fb] text-left" : "text-left"}>
      <button type="button" onClick={() => setSort((s) => ({ id: c.id, dir: s.id === c.id ? (s.dir === 1 ? -1 : 1) : c.num && c.id !== "rank" ? -1 : 1 }))}
        className="inline-flex items-center gap-1 whitespace-nowrap hover:text-navy-900" aria-label={`Susun ikut ${c.label}`}>
        {c.label}<span className={`text-[10px] ${sort.id === c.id ? "" : "text-muted opacity-60"}`}>{sort.id === c.id ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
  const mark = (on: boolean, k: string) => on
    ? <span className="inline-grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: colors[k] }} title={names[k]}>✓</span>
    : <span className="text-muted">—</span>;

  return (
    <div className="-mx-5 overflow-x-auto sm:mx-0">
      <table className="tbl text-sm">
        <thead><tr>{cols.map(head)}{kinds.map((k) => <th key={k} className="text-center">{names[k]}</th>)}</tr></thead>
        <tbody>
          {sorted.map((r) => {
            const isOpen = open.has(r.key);
            const beza = r.bmkpm === null ? null : r.ng - r.bmkpm;
            return (
              <Fragment key={r.key}>
                <tr className={`cursor-pointer ${isOpen ? "bg-navy-50/60" : "hover:bg-paper"}`} onClick={() => toggle(r.key)} aria-expanded={isOpen}>
                  <td className={`sticky left-0 z-[1] text-left ${isOpen ? "bg-[#f5f6fb]" : "bg-white"}`}>
                    <div className="flex items-start gap-1">
                      <span className="mt-0.5 w-3 shrink-0 text-xs text-muted">{isOpen ? "▾" : "▸"}</span>
                      <div className="min-w-0"><p className="font-medium leading-tight text-navy-900">{r.code}</p>
                        <p className="max-w-[9rem] truncate text-[11px] text-muted sm:max-w-[16rem]" title={r.name}>{r.name}</p></div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-left">{r.subject} <span className="text-xs text-muted">{r.sistem}</span></td>
                  <td className="num">{r.n}</td>
                  <td className="num font-semibold">{n2(r.ng)}</td>
                  <td className="num text-muted">{n2(r.bmkpm)}</td>
                  <td className={`num ${beza === null ? "" : beza > 0 ? "pos font-semibold" : "neg"}`}>{sign(beza)}</td>
                  <td className="num">{sign(r.lonjakan)} <span className="text-[11px] text-muted">{r.band ?? ""}</span></td>
                  <td className="whitespace-nowrap text-left text-xs">{r.sapText}</td>
                  {kinds.map((k) => <td key={k} className="text-center">{mark(r.awards[k], k)}</td>)}
                </tr>
                {isOpen && (
                  <tr className="bg-navy-50/40">
                    <td colSpan={8 + kinds.length} className="!py-2">
                      <p className="mb-1 text-xs text-muted">Kelas yang membentuk angka ini ({r.subject} {r.sistem}):</p>
                      <div className="flex flex-wrap gap-2">
                        {r.classes.map((c) => (
                          <span key={c.class} className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs tabular-nums">
                            <b className="text-navy-900">{c.class}</b> · {c.n} pelajar · min NG {n2(c.ng)} · lonjakan {sign(c.lonjakan)}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
