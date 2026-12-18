"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ReferenceArea, ReferenceLine,
  ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";

import { PROG_COLOR, GRADES, GRADE_COLOR, BANDS, BAND_COLOR } from "./palette";
export { PROG_COLOR, GRADES, GRADE_COLOR, BANDS, BAND_COLOR };
const INK = "#5d6482", GRID = "#e2e5ef";
/** Recharts wraps axis labels at spaces; no-break spaces keep "K1T1 · SES 3|4" on one line. */
/** Within ±0.05 of zero (after rounding): drawn grey, "about the same as the mean". */
const near = (v: number) => Math.abs(Math.round(v * 100) / 100) <= 0.05;
const nb = (t: string) => t.replace(/ /g, "\u00a0");
const LIGHT_GRADES = new Set(["B", "B-"]);
const tick = { fill: INK, fontSize: 11 };
const tooltipStyle = { borderRadius: 12, border: "1px solid #e2e5ef", boxShadow: "0 8px 24px rgba(27,34,102,.08)", fontSize: 12 };

function Swatches({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}
        </span>
      ))}
    </div>
  );
}

/** 100% stacked horizontal bars: grade spread per row. */
/** Charts grow in on screen; never while laying out for a PDF, in print, or when the user asks for less motion. */
const motionOK = () => typeof window !== "undefined";
/* while the page is being laid out for a PDF, finish any animation at once so labels are in place */
const dur = () => (typeof document === "undefined" ? 900 : document.documentElement.classList.contains("print-sim") ? 1
  : window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 400 : 900);

export function GradeSpread({ rows, height, labelWidth = 104, cats, param }: {
  /** link: the student list for this row; tapping a segment adds `${param}=<grade>` to it */
  rows: { label: string; total: number; counts: Record<string, number>; link?: string }[]; height?: number; labelWidth?: number;
  /** Categories other than PSPM grades (key in counts, legend label, colour, light = dark label text). */
  cats?: { key: string; label: string; color: string; light?: boolean }[];
  param?: string;
}) {
  const router = useRouter();
  const go = (i: number, key: string) => { const l = rows[i]?.link; if (l && param && rows[i].counts[key]) router.push(`${l}&${param}=${encodeURIComponent(key)}`); };
  const all = cats ?? GRADES.map((g) => ({ key: g, label: g, color: GRADE_COLOR[g], light: LIGHT_GRADES.has(g) }));
  const used = all.filter((c) => rows.some((r) => r.counts[c.key]));
  const data = rows.map((r) => ({ label: nb(r.label), total: r.total, ...Object.fromEntries(used.map((c) => [c.label, (100 * (r.counts[c.key] ?? 0)) / (r.total || 1)])) }));
  return (
    <div>
      <Swatches items={used.map((c) => ({ label: c.label, color: c.color }))} />
      <ResponsiveContainer width="100%" height={height ?? Math.max(120, rows.length * 30 + 30)}>
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 12, top: 4, bottom: 4 }} barCategoryGap={6}>
          <XAxis type="number" domain={[0, 100]} hide />
          <YAxis type="category" dataKey="label" width={labelWidth} tick={tick} axisLine={false} tickLine={false} interval={0} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, n]} cursor={{ fill: "#f3f4fb" }} />
          {used.map((c, i) => (
            <Bar key={c.key} dataKey={c.label} stackId="s" fill={c.color} stroke="#fff" strokeWidth={1}
              onClick={(_, idx) => go(idx, c.key)} style={param ? { cursor: "pointer" } : undefined}
              radius={i === used.length - 1 ? [0, 4, 4, 0] : i === 0 ? [4, 0, 0, 4] : 0} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out">
              {/* Label only when the segment is wide enough to hold it (narrow on phones and in PDFs) */}
              <LabelList dataKey={c.label} content={(p) => {
                const { x, y, width, height, value } = p as { x: number; y: number; width: number; height: number; value: number };
                if (!value || width < 30) return null;
                return <text x={x + width / 2} y={y + height / 2 + 3.5} textAnchor="middle" fill={c.light ? "#1a1f3d" : "#fff"} fontSize={10} fontWeight={600}>{`${Math.round(Number(value))}%`}</text>;
              }} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const TONE_UP = "#15803d", TONE_DOWN = "#b51c22";
/** Lepas min: KMK at or above BMKPM, compared at two decimals as shown */
const toneOf = (r?: { kmk: number | null; bmkpm: number | null }) =>
  !r || r.kmk === null || r.bmkpm === null ? null : Math.round(r.kmk * 100) >= Math.round(r.bmkpm * 100) ? TONE_UP : TONE_DOWN;

/** KMK vs BMKPM NG per subject: horizontal pairs, readable on phones. */
export function CompareBars({ rows, names = ["NG KMK", "NG BMKPM (min nasional)"], colors = ["#3b47b0", "#b9bed3"], animate, tone }: {
  /** Grow the bars in when the page opens */
  animate?: boolean;
  /** Colour each subject name: green when KMK is at or above BMKPM (lepas min), red when below */
  tone?: boolean;
  rows: { label: string; kmk: number | null; bmkpm: number | null }[];
  /** Legend and tooltip names of the two bars (default: KMK vs BMKPM) */
  names?: [string, string]; colors?: [string, string];
}) {
  const min = Math.max(0, Math.floor((Math.min(...rows.flatMap((r) => [r.kmk ?? 4, r.bmkpm ?? 4])) - 0.1) * 10) / 10);
  return (
    <div>
      <Swatches items={[{ label: names[0], color: colors[0] }, { label: names[1], color: colors[1] }]} />
      {tone && <p className="-mt-1 mb-2 text-[11px] text-muted">Nama subjek <b style={{ color: TONE_UP }}>hijau</b>: lepas min BMKPM · <b style={{ color: TONE_DOWN }}>merah</b>: bawah min BMKPM</p>}
      <ResponsiveContainer width="100%" height={rows.length * 30 + 30}>
        <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 36, top: 4, bottom: 4 }} barGap={1} barCategoryGap={5}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" domain={[min, 4]} tick={tick} axisLine={false} tickLine={false} tickCount={5} tickFormatter={(v) => Number(v).toFixed(2)} />
          <YAxis type="category" dataKey="label" width={84} axisLine={false} tickLine={false} interval={0}
            tick={tone ? (p: unknown) => {
              const { x, y, payload } = p as { x: number; y: number; payload: { value: string; index: number } };
              const c = toneOf(rows[payload.index]);
              return <text x={x} y={y} dy={3.5} textAnchor="end" fontSize={11} fontWeight={c ? 700 : 400} fill={c ?? INK}>{payload.value}</text>;
            } : tick} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v === null ? "—" : Number(v).toFixed(2), n === "kmk" ? names[0] : names[1]]} cursor={{ fill: "#f3f4fb" }} />
          <Bar dataKey="kmk" fill={colors[0]} radius={[0, 4, 4, 0]} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out">
            <LabelList dataKey="kmk" position="right" formatter={(v) => Number(v).toFixed(2)} style={{ fill: INK, fontSize: 10 }} />
          </Bar>
          <Bar dataKey="bmkpm" fill={colors[1]} radius={[0, 4, 4, 0]} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" animationBegin={150} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Two comparisons per row around zero: vs min KMK (navy) and vs min BMKPM (gold).
 * Bar colour = which comparison; value text turns red when clearly below (more than 0.05).
 * A row marked strong (e.g. "Keseluruhan") gets a bold label.
 */
type BenchSeries = { key: string; name: string; color: string };
const BENCH_DEFAULT: BenchSeries[] = [{ key: "kmk", name: "vs min KMK", color: "#3b47b0" }, { key: "bmkpm", name: "vs min BMKPM", color: "#c99000" }];

const ROW_H = 46;
export function BenchmarkBars({ rows, labelWidth = 132, series = BENCH_DEFAULT }: {
  rows: ({ label: string; strong?: boolean; detail?: string[] } & Record<string, unknown>)[]; labelWidth?: number; series?: BenchSeries[];
}) {
  const SER = series;
  const vals = rows.flatMap((r) => SER.map((s) => r[s.key])).filter((v): v is number => typeof v === "number");
  const lim = Math.max(0.1, ...vals.map(Math.abs)) * 1.9;
  const data = rows.map((r) => ({ ...r, label: nb(r.label) }));
  // All values at or above zero (e.g. lonjakan): start the axis at zero instead of leaving an empty left half
  const domain: [number, number] = vals.some((v) => v < 0) ? [-lim, lim] : [0, Math.max(0.1, ...vals) * 1.35];
  const valueLabel = (p: unknown) => {
    const { x, y, width, height, value } = p as { x: number; y: number; width: number; height: number; value: number | null };
    if (value === null || value === undefined) return null;
    const v = Number(value), neg = v < 0, tip = neg ? Math.min(x, x + width) : Math.max(x, x + width);
    return <text x={neg ? tip - 4 : tip + 4} y={y + height / 2 + 3.5} textAnchor={neg ? "end" : "start"}
      fill={near(v) ? INK : neg ? "#b51c22" : "#1b2266"} fontSize={10.5} fontWeight={700}>{Math.round(v * 100) === 0 ? "±0.00" : `${neg ? "−" : "+"}${Math.abs(v).toFixed(2)}`}</text>;
  };
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {SER.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}
      </div>
      <div className="relative">
      {/* Row bands behind the chart: a faint strip on every other row and a hairline between rows, label to bars */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {rows.map((r, i) => (
          <div key={i} className={`border-line/60 ${i % 2 === 0 ? "bg-[#f4f5fa]" : ""} ${i > 0 ? "border-t" : ""} rounded-sm`} style={{ height: ROW_H }} />
        ))}
      </div>
      <ResponsiveContainer width="100%" height={rows.length * ROW_H}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }} barCategoryGap={10} barGap={2}>
          <XAxis type="number" domain={domain} hide />
          <YAxis type="category" dataKey="label" width={labelWidth} axisLine={false} tickLine={false} interval={0}
            tick={(p: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => {
              const label = String(p.payload?.value ?? "");
              const strong = rows.find((r) => nb(r.label) === label)?.strong;
              return <text x={Number(p.x)} y={Number(p.y) + 4} textAnchor="end" fill={strong ? "#1b2266" : INK} fontSize={11} fontWeight={strong ? 700 : 400}>{label}</text>;
            }} />
          <ReferenceLine x={0} stroke="#9aa0bb" />
          <Tooltip cursor={{ fill: "#f3f4fb" }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const r = payload[0].payload as { label: string; detail?: string[] };
            return (
              <div style={tooltipStyle} className="bg-white px-3 py-2 text-xs">
                <p className="mb-0.5 font-semibold text-navy-900">{String(r.label).replace(/\u00a0/g, " ")}</p>
                {(r.detail ?? []).map((d) => <p key={d} className="text-muted">{d}</p>)}
              </div>
            );
          }} />
          {SER.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={3} barSize={13} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" minPointSize={2}>
              <LabelList dataKey={s.key} content={valueLabel} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Horizontal bars around zero: navy above, red below; value printed just past each bar end. */
export function DivergingBars({ rows, unit = "", height, labelWidth = 104 }: {
  rows: { label: string; value: number; highlight?: boolean; detail?: string[] }[]; unit?: string; height?: number; labelWidth?: number;
}) {
  const max = Math.max(0.1, ...rows.map((r) => Math.abs(r.value)));
  const lim = max * 1.9; // room for the value labels on both sides, clear of the category labels
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(120, rows.length * 30 + 16)}>
      <BarChart data={rows.map((r) => ({ ...r, label: nb(r.label) }))} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 4 }} barCategoryGap={6}>
        <XAxis type="number" domain={[-lim, lim]} hide />
        <YAxis type="category" dataKey="label" width={labelWidth} tick={tick} axisLine={false} tickLine={false} interval={0} />
        <ReferenceLine x={0} stroke="#9aa0bb" />
        <Tooltip cursor={{ fill: "#f3f4fb" }} content={({ active, payload }) => {
          if (!active || !payload?.length) return null;
          const r = payload[0].payload as { label: string; value: number; detail?: string[] };
          return (
            <div style={tooltipStyle} className="px-3 py-2 text-xs">
              <p className="font-semibold text-navy-900">{String(r.label).replace(/\u00a0/g, " ")}</p>
              {(r.detail ?? []).map((d) => <p key={d} className="text-muted">{d}</p>)}
              <p className="font-semibold">Beza lonjakan {`${r.value >= 0 ? "+" : "−"}${Math.abs(r.value).toFixed(2)}${unit}`}</p>
            </div>
          );
        }} />
        <Bar dataKey="value" radius={4} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" minPointSize={2}>
          {rows.map((r, i) => <Cell key={i} fill={near(r.value) ? "#b9bed3" : r.value >= 0 ? "#3b47b0" : "#e0242b"} opacity={r.highlight === false ? 0.35 : 1} />)}
          <LabelList dataKey="value" content={(p) => {
            const { x, y, width, height, value } = p as { x: number; y: number; width: number; height: number; value: number };
            const v = Number(value);
            const neg = v < 0;
            const tip = neg ? Math.min(x, x + width) : Math.max(x, x + width);
            return <text x={neg ? tip - 5 : tip + 5} y={y + height / 2 + 4} textAnchor={neg ? "end" : "start"}
              fill={near(v) ? INK : neg ? "#b51c22" : "#1b2266"} fontSize={11} fontWeight={700}>
              {`${neg ? "−" : "+"}${Math.abs(v).toFixed(2)}`}</text>;
          }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Simple vertical histogram; bins below a threshold turn red. */
export function Histogram({ bins, hrefs }: { bins: { label: string; n: number; alert?: boolean }[]; hrefs?: string[] }) {
  const router = useRouter();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={bins} margin={{ left: -18, right: 4, top: 18, bottom: 0 }} barCategoryGap={4}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
        <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v, "Pelajar"]} cursor={{ fill: "#f3f4fb" }} />
        <Bar dataKey="n" radius={[4, 4, 0, 0]} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out"
          onClick={(_, i) => { if (hrefs?.[i] && bins[i]?.n) router.push(hrefs[i]); }} style={hrefs ? { cursor: "pointer" } : undefined}>
          {bins.map((b, i) => <Cell key={i} fill={b.alert ? "#e0242b" : "#3b47b0"} />)}
          <LabelList dataKey="n" position="top" style={{ fill: INK, fontSize: 10 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Grouped vertical bars for a few named series (e.g. PNGS Sem I vs II per aliran). */
export function GroupedBars({ rows, series, domain, int, tilt, animate }: {
  animate?: boolean;
  rows: Record<string, string | number | null>[]; series: { key: string; label: string; color: string }[]; domain?: [number, number]; int?: boolean;
  /** Slant the category labels so long names do not collide on phones */
  tilt?: boolean;
}) {
  const f = (v: unknown) => (int ? String(Math.round(Number(v))) : Number(v).toFixed(2));
  return (
    <div>
      <Swatches items={series.map((s) => ({ label: s.label, color: s.color }))} />
      <ResponsiveContainer width="100%" height={tilt ? 270 : 240}>
        <BarChart data={rows} margin={{ left: -12, right: 8, top: 8, bottom: 0 }} barGap={2} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={tilt ? { ...tick, fontSize: 10 } : tick} axisLine={false} tickLine={false} interval={0}
            {...(tilt ? { angle: -30, textAnchor: "end", height: 52 } : {})} />
          <YAxis domain={domain ?? ["auto", "auto"]} tick={tick} axisLine={false} tickLine={false} tickCount={5} tickFormatter={f} allowDecimals={!int} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v === null ? "—" : f(v), series.find((s) => s.key === n)?.label ?? n]} cursor={{ fill: "#f3f4fb" }} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" animationBegin={i * 150} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Line chart over ordered points (semesters / sessions). */
export function TrendLines({ rows, series, domain, pct }: {
  rows: Record<string, string | number | null>[]; series: { key: string; label: string; color: string }[]; domain?: [number, number]; pct?: boolean;
}) {
  return (
    <div>
      {series.length > 1 && <Swatches items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={rows} margin={{ left: -12, right: 16, top: 12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} padding={{ left: 16, right: 16 }} interval={0} />
          <YAxis domain={domain ?? ["auto", "auto"]} tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => (pct ? `${Math.round(v)}%` : Number(v).toFixed(2))} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v === null ? "—" : pct ? `${Number(v).toFixed(1)}%` : Number(v).toFixed(2), series.find((s) => s.key === n)?.label ?? n]} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={{ r: 4, fill: s.color, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Band split (A*..D) as one 100% bar per row. */
export function BandSpread({ rows, animate }: { rows: { label: string; counts: Record<string, number>; strong?: boolean; link?: string }[]; animate?: boolean }) {
  const router = useRouter();
  // Tapping a band segment opens its students (row link + band)
  const go = (i: number, b: string) => { const l = rows[i]?.link; if (l && rows[i].counts[b]) router.push(`${l}&band=${encodeURIComponent(b)}`); };
  const data = rows.map((r) => {
    const t = BANDS.reduce((a, b) => a + (r.counts[b] ?? 0), 0) || 1;
    return { label: nb(r.label), ...Object.fromEntries(BANDS.map((b) => [b, (100 * (r.counts[b] ?? 0)) / t])) };
  });
  return (
    <div>
      <Swatches items={[
        { label: "A* ≥ +0.67", color: BAND_COLOR["A*"] }, { label: "A ≥ +0.33", color: BAND_COLOR.A },
        { label: "B ≥ 0", color: BAND_COLOR.B }, { label: "C ≥ −0.33", color: BAND_COLOR.C }, { label: "D", color: BAND_COLOR.D },
      ]} />
      <ResponsiveContainer width="100%" height={rows.length * 32 + 16}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 4 }} barCategoryGap={6}>
          <XAxis type="number" domain={[0, 100]} hide />
          <YAxis type="category" dataKey="label" width={104} axisLine={false} tickLine={false} interval={0}
            tick={(p: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => {
              const label = String(p.payload?.value ?? "");
              const strong = rows.find((r) => nb(r.label) === label)?.strong;
              return <text x={Number(p.x)} y={Number(p.y) + 4} textAnchor="end" fill={strong ? "#1b2266" : INK} fontSize={11} fontWeight={strong ? 700 : 400}>{label}</text>;
            }} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, `Band ${n}`]} cursor={{ fill: "#f3f4fb" }} />
          {BANDS.map((b, i) => (
            <Bar key={b} dataKey={b} stackId="b" fill={BAND_COLOR[b]} stroke="#fff" strokeWidth={1}
              onClick={(_, idx) => go(idx, b)} style={rows.some((r) => r.link) ? { cursor: "pointer" } : undefined}
              radius={i === 0 ? [4, 0, 0, 4] : i === BANDS.length - 1 ? [0, 4, 4, 0] : 0} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out">
              <LabelList dataKey={b} position="center" formatter={(v) => (Number(v) >= 12 ? `${Math.round(Number(v))}%` : "")}
                style={{ fill: b === "B" ? "#1a1f3d" : "#fff", fontSize: 10, fontWeight: 600 }} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Student profile: TOV → PSPM I → PSPM II per subject on the NG scale. */
export function SubjectJourney({ rows, labels }: { rows: { subject: string; tov: number | null; p1: number | null; p2: number | null }[]; labels: [string, string, string] }) {
  const pts = labels.map((l, i) => ({ label: l, ...Object.fromEntries(rows.map((r) => [r.subject, [r.tov, r.p1, r.p2][i]])) }));
  const colors = ["#3b47b0", "#c99000", "#e0242b", "#1b2266", "#6e79cc"];
  // Room below 1.50 only when a grade sits there (e.g. TOV F)
  const vals = rows.flatMap((r) => [r.tov, r.p1, r.p2]).filter((v): v is number => v !== null);
  const lo = Math.min(1.5, ...vals.map((v) => Math.floor((v - 0.2) * 2) / 2));
  return (
    <div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={pts} margin={{ left: -12, right: 24, top: 12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} padding={{ left: 24, right: 24 }} />
          <YAxis domain={[lo, 4]} ticks={[0, 1, 2, 2.67, 3, 3.33, 3.67, 4].filter((t) => t >= lo)} tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => Number(v).toFixed(2)} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v === null ? "—" : Number(v).toFixed(2), n]} />
          {rows.map((r, i) => (
            <Line key={r.subject} dataKey={r.subject} stroke={colors[i % colors.length]} strokeWidth={2}
              dot={{ r: 4, fill: colors[i % colors.length], stroke: "#fff", strokeWidth: 2 }} isAnimationActive={motionOK()} animationDuration={dur()} animationEasing="ease-out" connectNulls />
          ))}
          <Legend verticalAlign="top" wrapperStyle={{ fontSize: 11, color: INK, paddingBottom: 8 }} iconType="circle" iconSize={8} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Charts measure their width on screen, so printing straight away leaves them at screen width and they
 * run off the A4 page. Narrow the page to the A4 printable width first, let the charts redraw, then print.
 */
/** Tell the server a page was saved as PDF (usage log). */
export function trackPdf() {
  try {
    const body = JSON.stringify({ kind: "pdf", path: location.pathname + location.search });
    if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" })))
      fetch("/api/track", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  } catch { /* ignore */ }
}

/** Save the page as PDF: lay it out at A4 width, then open the print dialog. extra: a class set on <html> while printing (e.g. to print one part only). */
export function printSized(extra?: string) {
  trackPdf();
  const html = document.documentElement;
  html.classList.add("print-sim");
  if (extra) html.classList.add(extra);
  window.dispatchEvent(new Event("resize"));
  const done = () => { html.classList.remove("print-sim"); if (extra) html.classList.remove(extra); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  // print() blocks until the dialog closes in most browsers; restore the layout then too, in case afterprint never fires
  setTimeout(() => { window.print(); setTimeout(done, 300); }, 1300);
}

export function PrintButton({ label = "Simpan PDF", className = "", ghost = false, bare = false }: { label?: string; className?: string; ghost?: boolean; bare?: boolean }) {
  return (
    <button type="button" onClick={() => printSized()} className={`${bare ? "" : ghost ? "btn-ghost" : "btn"} no-print ${className}`}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" />
      </svg>
      {label}
    </button>
  );
}

export type LKPoint = { key: string; label: string; sub: string; x: number; y: number; mine?: boolean };
/**
 * Lonjakan (across) against % Kekal A (up), one dot per lecturer × subject with at least one TOV A student.
 * Dashed lines are the KMK means, splitting the plane into four groups.
 */
export function LonjakanKekal({ points, xRef, yRef, xLabel = "Lonjakan min (NG PSPM − NG TOV)", refNote = "Garis putus = min KMK" }: {
  points: LKPoint[]; xRef: number | null; yRef: number | null; xLabel?: string; refNote?: string;
}) {
  const xs = points.map((p) => p.x).concat(xRef ?? []), ys = points.map((p) => p.y).concat(yRef ?? []);
  const xPad = Math.max(0.05, (Math.max(...xs) - Math.min(...xs)) * 0.08);
  const x0 = Math.floor((Math.min(...xs) - xPad) * 20) / 20, x1 = Math.ceil((Math.max(...xs) + xPad) * 20) / 20;
  const y0 = Math.max(0, Math.floor((Math.min(...ys) - 4) / 5) * 5), y1 = 100;
  const xr = xRef ?? (x0 + x1) / 2, yr = yRef ?? (y0 + y1) / 2;
  const q = (x1_: number, x2: number, y1_: number, y2: number, value: string, position: "insideTopLeft" | "insideTopRight" | "insideBottomLeft" | "insideBottomRight", fill: string) =>
    <ReferenceArea x1={x1_} x2={x2} y1={y1_} y2={y2} fill={fill} fillOpacity={0.05} stroke="none" ifOverflow="hidden"
      label={{ value, position, fontSize: 10, fill: INK }} />;
  const mine = points.filter((p) => p.mine), rest = points.filter((p) => !p.mine);
  return (
    <div>
      <Swatches items={[{ label: "Pensyarah", color: "#3b47b0" }, ...(mine.length ? [{ label: "Anda", color: "#f5c400" }] : []), { label: refNote, color: "#b9bed3" }]} />
      <ResponsiveContainer width="100%" height={340}>
        <ScatterChart margin={{ top: 8, right: 16, bottom: 22, left: 0 }}>
          <CartesianGrid stroke={GRID} />
          {q(xr, x1, yr, y1, "Lonjakan & Kekal A tinggi", "insideTopRight", "#2a9d8f")}
          {q(x0, xr, yr, y1, "Kekal A tinggi, lonjakan rendah", "insideTopLeft", "#3b47b0")}
          {q(xr, x1, y0, yr, "Lonjakan tinggi, Kekal A rendah", "insideBottomRight", "#c99000")}
          {q(x0, xr, y0, yr, "Perlu sokongan", "insideBottomLeft", "#e0242b")}
          <XAxis type="number" dataKey="x" domain={[x0, x1]} tick={tick} tickFormatter={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))}
            label={{ value: xLabel, position: "insideBottom", offset: -12, fontSize: 11, fill: INK }} />
          <YAxis type="number" dataKey="y" domain={[y0, y1]} tick={tick} tickFormatter={(v) => `${v}%`} width={44} />
          <ZAxis range={[70, 70]} />
          {xRef !== null && <ReferenceLine x={xRef} stroke="#9aa0b8" strokeDasharray="4 4" />}
          {yRef !== null && <ReferenceLine y={yRef} stroke="#9aa0b8" strokeDasharray="4 4" />}
          <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as LKPoint | undefined;
            if (!p) return null;
            return <div style={tooltipStyle} className="bg-white px-3 py-2">
              <p className="font-semibold text-navy-900">{p.label}</p><p className="text-xs text-muted">{p.sub}</p>
              <p className="mt-1 text-xs">{xLabel.split(" (")[0]} <b>{p.x > 0 ? "+" : ""}{p.x.toFixed(2)}</b> · Kekal A <b>{p.y.toFixed(0)}%</b></p>
            </div>;
          }} />
          <Scatter data={rest} fill="#3b47b0" fillOpacity={0.75} isAnimationActive={motionOK()} animationDuration={dur()} />
          {mine.length > 0 && <Scatter data={mine} fill="#f5c400" stroke="#1b2266" strokeWidth={1.5} isAnimationActive={motionOK()} animationDuration={dur()} />}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/** n / of: class averages (Perjalanan gred per kelas): how many of the class's students the mean counts. */
export type JourneyPoint = { label: string; ng: number | null; grade: string | null; mark: number | null; kind: "tov" | "diag" | "pspm"; n?: number; of?: number };
export type JourneySubject = { subject: string; points: JourneyPoint[]; etr1: number | null; etr2: number | null; etr1Grade: string | null; etr2Grade: string | null; split: string | null; end1: string };

/**
 * Perjalanan gred with a subject picker. "Semua subjek": TOV and PSPM only, one line per subject.
 * One subject: TOV, then Diagnostik 1–3 and PSPM of each semester on the same NG scale (diagnostik grade → NG),
 * with the semester boundary and each semester's sasaran.
 */
export function JourneyPicker({ all, labels, subjects }: {
  all: { subject: string; tov: number | null; p1: number | null; p2: number | null }[];
  labels: [string, string, string]; subjects: JourneySubject[];
}) {
  const [pick, setPick] = useState<string>("");
  const one = subjects.find((s) => s.subject === pick);
  const printable = subjects.filter((x) => x.points.some((p) => p.ng !== null));
  const btn = (on: boolean) => `rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${on ? "bg-navy-900 text-white" : "bg-white text-muted ring-1 ring-line hover:text-navy-900"}`;
  return (
    <div>
      {subjects.length > 0 && (
        <div className="no-print mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Pilih subjek">
          <button type="button" role="tab" aria-selected={!one} className={btn(!one)} onClick={() => setPick("")}>Semua subjek</button>
          {subjects.map((s) => <button key={s.subject} type="button" role="tab" aria-selected={pick === s.subject} className={btn(pick === s.subject)} onClick={() => setPick(s.subject)}>{s.subject}</button>)}
        </div>
      )}
      <div className="print:hidden">
        {one ? <OneJourney s={one} /> : <SubjectJourney rows={all} labels={labels} />}
        <p className="mt-1 text-[11px] text-muted">{one ? "TOV, Diagnostik (D1–D3) dan PSPM setiap semester, dalam nilai gred. Garis putus-putus: sasaran semester." : "TOV dan PSPM setiap subjek. Pilih subjek untuk melihat Diagnostik sekali."}</p>
      </div>
      {/* Download: always every subject together, then each subject with Diagnostik, two per row */}
      <div className="hidden print:block">
        <SubjectJourney rows={all} labels={labels} />
        <p className="mt-1 text-[11px] text-muted">Semua subjek: TOV dan PSPM.</p>
        {printable.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            {printable.map((x) => (
              <div key={x.subject} className="break-inside-avoid">
                <p className="text-xs font-semibold text-navy-900">{x.subject}</p>
                <OneJourney s={x} height={170} />
              </div>
            ))}
          </div>
        )}
        {printable.length > 0 && <p className="mt-1 text-[11px] text-muted">Setiap subjek: TOV, Diagnostik (D1–D3) dan PSPM setiap semester, dalam nilai gred. Garis putus-putus: sasaran semester.</p>}
      </div>
    </div>
  );
}

export function OneJourney({ s, height = 240 }: { s: JourneySubject; height?: number }) {
  const vals = s.points.map((p) => p.ng).filter((v): v is number => v !== null);
  const lo = Math.min(1.5, ...vals.map((v) => Math.floor((v - 0.2) * 2) / 2));
  const ticks = [0, 1, 1.67, 2, 2.33, 2.67, 3, 3.33, 3.67, 4].filter((t) => t >= lo);
  const first = s.points[0]?.label, last = s.points.at(-1)?.label;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={s.points} margin={{ left: -12, right: 24, top: 12, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} padding={{ left: 12, right: 12 }} interval={0}
          angle={s.points.length > 6 ? -35 : 0} textAnchor={s.points.length > 6 ? "end" : "middle"} height={s.points.length > 6 ? 42 : 30} />
        <YAxis domain={[lo, 4]} ticks={ticks} tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => Number(v).toFixed(2)} />
        {s.split && <ReferenceLine x={s.split} stroke="#9aa1bd" strokeDasharray="2 4" />}
        {s.etr1 !== null && first && <ReferenceLine segment={[{ x: first, y: s.etr1 }, { x: s.end1, y: s.etr1 }]} stroke="#c99000" strokeDasharray="5 4"
          label={{ value: `Sasaran ${s.etr1Grade ?? ""}`, position: "insideTopLeft", fill: "#8a6a00", fontSize: 10 }} />}
        {s.etr2 !== null && s.split && last && <ReferenceLine segment={[{ x: s.split, y: s.etr2 }, { x: last, y: s.etr2 }]} stroke="#c99000" strokeDasharray="5 4"
          label={{ value: `Sasaran ${s.etr2Grade ?? ""}`, position: "insideTopRight", fill: "#8a6a00", fontSize: 10 }} />}
        <Tooltip contentStyle={tooltipStyle} content={({ active, payload }) => {
          const p = active && payload?.[0]?.payload as JourneyPoint | undefined;
          if (!p) return null;
          return (
            <div style={{ ...tooltipStyle, background: "#fff", padding: "6px 10px" }}>
              <p className="font-semibold text-navy-900">{p.label}</p>
              {p.n !== undefined
                ? <p className="text-muted">{p.ng !== null ? `Min NG ${p.ng.toFixed(2)} · ${p.n}/${p.of} pelajar` : "Belum ada"}</p>
                : <p className="text-muted">{p.grade ?? "—"}{p.ng !== null ? ` · ${p.ng.toFixed(2)}` : ""}{p.mark !== null ? ` · markah ${p.mark}%` : ""}</p>}
            </div>
          );
        }} />
        <Line dataKey="ng" stroke="#3b47b0" strokeWidth={2} connectNulls isAnimationActive={motionOK()} animationDuration={dur()}
          dot={(props: { cx?: number; cy?: number; index?: number; payload?: JourneyPoint }) => {
            const { cx, cy, payload: p, index } = props;
            if (cx == null || cy == null || !p || p.ng === null) return <g key={index} />;
            const fill = p.kind === "pspm" ? "#1b2266" : p.kind === "tov" ? "#c99000" : "#6e79cc";
            return <circle key={index} cx={cx} cy={cy} r={p.kind === "diag" ? 4 : 5.5} fill={fill} stroke="#fff" strokeWidth={2} />;
          }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

const CLASS_COLORS = ["#3b47b0", "#c99000", "#e0242b", "#1b2266", "#2a9d8f", "#8f5bd6", "#6e79cc", "#d9730d"];

/** One semester, every class: one line per class over TOV, D1–D3 and PSPM (class mean NG). */
function ClassLines({ labels, rows }: { labels: string[]; rows: { key: string; label: string; points: JourneyPoint[] }[] }) {
  const data = labels.map((l, i) => ({ label: l, ...Object.fromEntries(rows.map((r) => [r.key, r.points[i]?.ng ?? null])) }));
  const vals = rows.flatMap((r) => r.points.map((p) => p.ng)).filter((v): v is number => v !== null);
  const lo = Math.min(1.5, ...vals.map((v) => Math.floor((v - 0.2) * 2) / 2));
  return (
    <ResponsiveContainer width="100%" height={230}>
      <LineChart data={data} margin={{ left: -12, right: 24, top: 12, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} padding={{ left: 16, right: 16 }} interval={0} />
        <YAxis domain={[lo, 4]} ticks={[0, 1, 1.67, 2, 2.33, 2.67, 3, 3.33, 3.67, 4].filter((t) => t >= lo)} tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => Number(v).toFixed(2)} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v === null || v === undefined ? "—" : Number(v).toFixed(2), rows.find((r) => r.key === n)?.label ?? n]} />
        {rows.map((r, i) => (
          <Line key={r.key} dataKey={r.key} name={r.key} stroke={CLASS_COLORS[i % CLASS_COLORS.length]} strokeWidth={2} connectNulls
            dot={{ r: 3.5, fill: CLASS_COLORS[i % CLASS_COLORS.length], stroke: "#fff", strokeWidth: 1.5 }} isAnimationActive={motionOK()} animationDuration={dur()} />
        ))}
        <Legend verticalAlign="top" wrapperStyle={{ fontSize: 11, color: INK, paddingBottom: 8 }} iconType="circle" iconSize={8}
          formatter={(v) => rows.find((r) => r.key === v)?.label ?? v} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export type ClassJourneySem = {
  title: string; labels: string[];
  classes: { key: string; label: string; n: number; etr: number | null; points: JourneyPoint[] }[];
};

/**
 * Lecturer profile: Perjalanan gred per kelas, one set per semester. Each set: every class together
 * (when there is more than one), then each class with its mean sasaran, two per row on a wide screen and in print.
 */
export function ClassJourneys({ sems }: { sems: ClassJourneySem[] }) {
  return (
    <div className="space-y-6">
      {sems.map((s) => (
        <section key={s.title}>
          <h3 className="text-sm font-bold text-navy-900">{s.title}</h3>
          {!s.classes.length ? <p className="mt-1 text-sm text-muted">Tiada kelas bagi semester ini.</p> : (
            <>
              {s.classes.length > 1 && (
                <div className="mt-2 break-inside-avoid">
                  <ClassLines labels={s.labels} rows={s.classes} />
                  <p className="mt-1 text-[11px] text-muted">Semua kelas: min NG setiap langkah.</p>
                </div>
              )}
              <div className="mt-3 grid gap-x-4 gap-y-4 sm:grid-cols-2 print:grid-cols-2 print:gap-y-3">
                {s.classes.map((c) => (
                  <div key={c.key} className="break-inside-avoid">
                    <p className="text-xs font-semibold text-navy-900">{c.label} <span className="font-normal text-muted">· {c.n} pelajar</span></p>
                    <OneJourney height={180} s={{ subject: c.label, points: c.points, etr1: c.etr, etr2: null, etr1Grade: c.etr === null ? null : `min ${c.etr.toFixed(2)}`,
                      etr2Grade: null, split: null, end1: c.points.at(-1)!.label }} />
                    <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-[11px] tabular-nums text-muted">
                      {c.points.map((p) => <span key={p.label}>{p.label} <b className="text-navy-900">{p.ng === null ? "—" : p.ng.toFixed(2)}</b></span>)}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      ))}
      <p className="text-[11px] text-muted">Min NG pelajar kelas yang ada gred bagi setiap langkah: TOV, Diagnostik (gred ditukar kepada NG) dan PSPM. Garis putus-putus: min sasaran. Tanda — bermaksud belum ada markah atau gred.</p>
    </div>
  );
}
