/**
 * Analisis PNGS on the PSPM page: how many students have a PNGS inside a chosen range.
 * A student is in range when lo ≤ PNGS ≤ hi (both ends included), so 3.50–4.00 includes 4.00.
 * The student list gets pmax only when hi is below 4.00, so both count the same students.
 * Pure helpers, safe in server and client code.
 */
export type PngsRow = {
  /** official PNGS (2 decimals) */
  pngs: number;
  aliran: string; jurusan: string;
  /** display names for the sistem and jurusan */
  sistem: string; jurName: string;
  /** students with this PNGS in this aliran */
  n: number;
};

export const PNGS_MAX = 4;
export const PNGS_STEP = 0.01;

/** Quick choices above the slider. */
export const PNGS_PRESETS = [
  { label: "4.00", lo: 4, hi: 4 },
  { label: "3.50–4.00", lo: 3.5, hi: 4 },
  { label: "3.00–3.49", lo: 3, hi: 3.49 },
  { label: "2.00–2.99", lo: 2, hi: 2.99 },
  { label: "< 2.00", lo: 0, hi: 1.99 },
  { label: "Semua", lo: 0, hi: 4 },
] as const;

const r2 = (x: number) => Math.round(x * 100) / 100;

/** A valid range: two decimals, inside 0.00–4.00, low end first. */
export function clampRange(lo: number, hi: number): [number, number] {
  const c = (x: number) => (Number.isFinite(x) ? Math.min(PNGS_MAX, Math.max(0, r2(x))) : 0);
  const a = c(lo), b = Number.isFinite(hi) ? c(hi) : PNGS_MAX;
  return a <= b ? [a, b] : [b, a];
}

/** One PNGS value from a URL (0.00–4.00), or null when missing or not a number. */
export function pngsParam(v: string | undefined | null): number | null {
  if (v === undefined || v === null || v.trim() === "") return null;
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 && x <= PNGS_MAX ? r2(x) : null;
}

/** lo ≤ p ≤ hi; a top end of 4.00 has no upper limit (official PNGS never passes 4.00). */
export const inRange = (p: number, lo: number, hi: number) => p >= lo - 1e-9 && (hi >= PNGS_MAX || p <= hi + 1e-9);

/** "4.00", "3.50–4.00", or with one end only "PNGS ≥ 3.50" style text. */
export function rangeLabel(lo: number | null, hi: number | null) {
  if (lo !== null && hi !== null) return lo === hi ? lo.toFixed(2) : `${lo.toFixed(2)}–${hi.toFixed(2)}`;
  if (lo !== null) return lo >= PNGS_MAX ? PNGS_MAX.toFixed(2) : `≥ ${lo.toFixed(2)}`;
  if (hi !== null) return `≤ ${hi.toFixed(2)}`;
  return "";
}

export type PngsGroup = { aliran: string; jurusan: string; sistem: string; jurName: string; total: number; n: number; pct: number | null };
export type PngsSummary = { total: number; n: number; pct: number | null; mean: number | null; groups: PngsGroup[] };

/** Students in range out of all students with a PNGS, their mean PNGS, and the same per aliran (aliran order). */
export function summarise(rows: PngsRow[], lo: number, hi: number): PngsSummary {
  let total = 0, n = 0, sum = 0;
  const g = new Map<string, PngsGroup>();
  for (const r of rows) {
    const x = g.get(r.aliran) ?? { aliran: r.aliran, jurusan: r.jurusan, sistem: r.sistem, jurName: r.jurName, total: 0, n: 0, pct: null };
    g.set(r.aliran, x);
    total += r.n; x.total += r.n;
    if (inRange(r.pngs, lo, hi)) { n += r.n; sum += r.pngs * r.n; x.n += r.n; }
  }
  const groups = [...g.values()].sort((a, b) => a.aliran.localeCompare(b.aliran));
  for (const x of groups) x.pct = x.total ? (100 * x.n) / x.total : null;
  return { total, n, pct: total ? (100 * n) / total : null, mean: n ? sum / n : null, groups };
}

/** Students at or above a PNGS (the PNGS 4.00 and PNGS 3.50 ke atas cards). */
export function atLeast(rows: PngsRow[], min: number) {
  const s = summarise(rows, min, PNGS_MAX);
  return { n: s.n, total: s.total, pct: s.pct };
}

/** Counts in 0.05-wide buckets 0.00–0.04 … 3.95–3.99, then 4.00 alone (81 bars), split into in range and not. */
export function buckets(rows: PngsRow[], lo: number, hi: number) {
  const out = Array.from({ length: 81 }, (_, k) => ({ from: k * 0.05, inside: 0, outside: 0 }));
  for (const r of rows) {
    const k = Math.min(80, Math.max(0, Math.floor(r.pngs * 20 + 1e-9)));
    if (inRange(r.pngs, lo, hi)) out[k].inside += r.n; else out[k].outside += r.n;
  }
  return out;
}
