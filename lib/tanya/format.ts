/** Tanya data: display helpers shared by the page and the Excel download. */

/** Column heading from a query alias: bil_pelajar → Bil pelajar, ng → NG. */
export function colLabel(c: string) {
  const up = new Set(["ng", "pngs", "pngk", "tov", "bmkpm", "pspm", "pspm1", "pspm2", "etr", "sds", "ses", "kmk", "a", "jk"]);
  const s = c.split("_").filter(Boolean).map((w) => (up.has(w.toLowerCase()) ? w.toUpperCase() : w)).join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A cell as text: numbers keep up to 2 decimal places, true/false as Ya/Tidak. */
export function cellText(v: unknown) {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Ya" : "Tidak";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  return String(v);
}
