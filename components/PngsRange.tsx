"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { listHref, type ListFilter } from "@/lib/links";
import { PNGS_MAX, PNGS_STEP, PNGS_PRESETS, clampRange, summarise, buckets, rangeLabel, type PngsRow } from "@/lib/pngs";

const n2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const p1 = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);

/**
 * Analisis PNGS: pick a PNGS range with a two-handle slider (or a quick choice, or by typing),
 * see how many students fall in it, their mean PNGS, a strip of the PNGS spread and the same per aliran.
 * Figures only (no names); "Lihat pelajar" opens the student list, which keeps its own scope.
 */
export function PngsRange({ rows, list, start = [3.5, PNGS_MAX] }: { rows: PngsRow[]; list: ListFilter; start?: [number, number] }) {
  const [[lo, hi], setRange] = useState<[number, number]>(clampRange(start[0], start[1]));
  const set = (a: number, b: number) => setRange(clampRange(a, b));
  const s = useMemo(() => summarise(rows, lo, hi), [rows, lo, hi]);
  const bars = useMemo(() => buckets(rows, lo, hi), [rows, lo, hi]);
  const top = Math.max(1, ...bars.map((b) => b.inside + b.outside));
  const href = (x: Partial<ListFilter> = {}) => listHref({ ...list, pmin: lo.toFixed(2), pmax: hi < PNGS_MAX ? hi.toFixed(2) : undefined, ...x });
  const pos = (v: number) => `${(v / PNGS_MAX) * 100}%`;
  const label = rangeLabel(lo, hi);

  return (
    <div>
      <div className="no-print flex flex-wrap gap-1.5" role="group" aria-label="Pilihan cepat julat PNGS">
        {PNGS_PRESETS.map((p) => {
          const on = p.lo === lo && p.hi === hi;
          return (
            <button key={p.label} type="button" onClick={() => set(p.lo, p.hi)} aria-pressed={on}
              className={`chip ring-1 ${on ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-navy-800 ring-line hover:bg-navy-50"}`}>{p.label}</button>
          );
        })}
      </div>

      {/* Spread of PNGS in 0.05 steps, lined up under the slider; navy = inside the range */}
      <div className="mt-4 flex h-16 items-end gap-px px-[10px]" aria-hidden="true">
        {bars.map((b, i) => {
          const h = ((b.inside + b.outside) / top) * 100;
          return (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`${i === 80 ? "4.00" : `${b.from.toFixed(2)}–${(b.from + 0.04).toFixed(2)}`}: ${b.inside + b.outside} pelajar`}>
              <div className="flex flex-col justify-end overflow-hidden rounded-t-sm" style={{ height: `${h}%`, minHeight: b.inside + b.outside ? 2 : 0 }}>
                {b.outside > 0 && <div className="bg-navy-100" style={{ flexGrow: b.outside }} />}
                {b.inside > 0 && <div className="bg-navy-600" style={{ flexGrow: b.inside }} />}
              </div>
            </div>
          );
        })}
      </div>

      <div className="range2 no-print mt-1">
        {/* thumbs are 20px wide, so their centres run from 10px to 100% − 10px: track and bars use the same inset */}
        <div className="absolute inset-y-0 left-[10px] right-[10px]">
          <div className="range2-track" />
          <div className="range2-fill" style={{ left: pos(lo), right: `calc(100% - ${pos(hi)})` }} />
        </div>
        <input type="range" min={0} max={PNGS_MAX} step={PNGS_STEP} value={lo} aria-label="PNGS terendah"
          onChange={(e) => set(Math.min(Number(e.target.value), hi), hi)} style={{ zIndex: lo > PNGS_MAX - 0.5 ? 4 : 3 }} />
        <input type="range" min={0} max={PNGS_MAX} step={PNGS_STEP} value={hi} aria-label="PNGS tertinggi"
          onChange={(e) => set(lo, Math.max(Number(e.target.value), lo))} style={{ zIndex: 3 }} />
      </div>
      <div className="flex justify-between px-px text-[11px] tabular-nums text-muted" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((v) => <span key={v}>{v.toFixed(2)}</span>)}
      </div>

      <div className="no-print mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">PNGS dari</span>
        <NumBox value={lo} label="PNGS dari" onCommit={(x) => set(Math.min(x, hi), hi)} />
        <span className="text-muted">hingga</span>
        <NumBox value={hi} label="PNGS hingga" onCommit={(x) => set(lo, Math.max(x, lo))} />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3" aria-live="polite">
        <div className="rounded-xl bg-navy-50 p-3">
          <p className="stat-label">PNGS {label}</p>
          <p className="stat-value">{s.n} <span className="text-sm font-semibold text-muted">pelajar</span></p>
          {s.n > 0 && <Link href={href()} className="no-print mt-1 inline-block text-[11px] font-medium text-navy-700 hover:underline">Lihat pelajar →</Link>}
        </div>
        <div className="rounded-xl bg-navy-50 p-3">
          <p className="stat-label">Peratus</p>
          <p className="stat-value">{p1(s.pct)}</p>
          <p className="stat-sub">daripada {s.total} pelajar yang ada PNGS</p>
        </div>
        <div className="rounded-xl bg-navy-50 p-3">
          <p className="stat-label">Min PNGS dalam julat</p>
          <p className="stat-value">{n2(s.mean)}</p>
        </div>
      </div>

      {s.groups.length > 0 && (
        <div className="-mx-5 mt-4 overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Aliran</th><th>Sistem</th><th className="num">PNGS {label}</th><th className="num">Pelajar ada PNGS</th><th className="num">%</th></tr></thead>
            <tbody>{s.groups.map((g) => (
              <tr key={g.aliran}>
                <td><span className="font-semibold text-navy-900">{g.aliran}</span> <span className="text-xs text-muted">{g.jurName}</span></td>
                <td className="whitespace-nowrap text-muted">{g.sistem}</td>
                <td className="num">{g.n ? <Link href={href({ aliran: g.aliran })} className="font-semibold text-navy-700 hover:underline">{g.n}</Link> : <span className="text-muted">0</span>}</td>
                <td className="num text-muted">{g.total}</td>
                <td className="num">{p1(g.pct)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Typed end of the range: keeps what is being typed while focused, applies each complete number (e.g. 3, 3.5, 3.67). */
function NumBox({ value, label, onCommit }: { value: number; label: string; onCommit: (x: number) => void }) {
  const [text, setText] = useState(value.toFixed(2));
  const [focus, setFocus] = useState(false);
  const commit = (t: string) => { const x = Number(t); if (t.trim() !== "" && Number.isFinite(x)) onCommit(x); };
  return (
    <input type="number" inputMode="decimal" className="input !min-h-9 !w-24 tabular-nums" min={0} max={PNGS_MAX} step={PNGS_STEP} aria-label={label}
      value={focus ? text : value.toFixed(2)}
      onFocus={() => { setText(value.toFixed(2)); setFocus(true); }}
      onChange={(e) => { setText(e.target.value); if (/^\d(\.\d{1,2})?$/.test(e.target.value)) commit(e.target.value); }}
      onBlur={() => { commit(text); setFocus(false); }}
      onKeyDown={(e) => { if (e.key === "Enter") commit(text); }} />
  );
}
