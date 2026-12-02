/**
 * Classical test theory item analysis.
 *  p      difficulty index = mean mark / max mark (0 = nobody scored, 1 = everyone full marks)
 *  D      discrimination = (mean of top 27% − mean of bottom 27%) / max, groups by total score
 *  rit    corrected item–total correlation (item vs total without that item)
 *  alpha  Cronbach's alpha; alphaIfDeleted per item
 */
export type ItemStat = {
  no: number; max: number; topic: string | null; mean: number; p: number; D: number; rit: number;
  alphaIfDeleted: number; zeroPct: number; fullPct: number; flags: string[];
};
export type TestStat = {
  n: number; k: number; maxTotal: number; mean: number; sd: number; meanPct: number; alpha: number; sem: number;
  items: ItemStat[]; hist: { lo: number; hi: number; n: number }[];
};

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const variance = (a: number[]) => { const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1); };
function corr(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}
function alphaOf(cols: number[][]) {
  const k = cols.length;
  if (k < 2) return NaN;
  const totals = cols[0].map((_, i) => cols.reduce((s, c) => s + c[i], 0));
  const vt = variance(totals);
  return vt ? (k / (k - 1)) * (1 - cols.reduce((s, c) => s + variance(c), 0) / vt) : NaN;
}

export function analyse(
  items: { no: number; max: number; topic: string | null }[],
  scores: Map<string, Map<number, number>>,
): TestStat {
  const students = [...scores.keys()];
  const cols = items.map((it) => students.map((m) => scores.get(m)?.get(it.no) ?? 0));
  const totals = students.map((_, i) => cols.reduce((s, c) => s + c[i], 0));
  const maxTotal = items.reduce((s, it) => s + it.max, 0);
  const alpha = alphaOf(cols);

  const order = totals.map((t, i) => [t, i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
  const g = Math.max(1, Math.round(students.length * 0.27));
  const top = order.slice(0, g), bottom = order.slice(-g);

  const stats: ItemStat[] = items.map((it, j) => {
    const c = cols[j];
    const m = mean(c);
    const p = m / it.max;
    const D = (mean(top.map((i) => c[i])) - mean(bottom.map((i) => c[i]))) / it.max;
    const rest = totals.map((t, i) => t - c[i]);
    const rit = corr(c, rest);
    const aid = alphaOf(cols.filter((_, x) => x !== j));
    const flags: string[] = [];
    if (p > 0.9) flags.push("terlalu mudah");
    if (p < 0.3) flags.push("terlalu sukar");
    if (D < 0.2) flags.push("diskriminasi lemah");
    if (rit < 0.15) flags.push("tidak selari dengan ujian");
    if (aid > alpha + 0.01) flags.push("buang → α naik");
    return {
      no: it.no, max: it.max, topic: it.topic, mean: m, p, D, rit, alphaIfDeleted: aid,
      zeroPct: (100 * c.filter((x) => x === 0).length) / c.length,
      fullPct: (100 * c.filter((x) => x >= it.max).length) / c.length, flags,
    };
  });

  const sd = Math.sqrt(variance(totals));
  const bins = 10;
  const hist = Array.from({ length: bins }, (_, i) => ({ lo: (i * maxTotal) / bins, hi: ((i + 1) * maxTotal) / bins, n: 0 }));
  for (const t of totals) hist[Math.min(bins - 1, Math.floor((t / maxTotal) * bins))].n++;

  return {
    n: students.length, k: items.length, maxTotal, mean: mean(totals), sd, meanPct: (100 * mean(totals)) / maxTotal,
    alpha, sem: sd * Math.sqrt(Math.max(0, 1 - alpha)), items: stats, hist,
  };
}
