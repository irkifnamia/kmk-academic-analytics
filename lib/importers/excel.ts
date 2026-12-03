import ExcelJS from "exceljs";

export type Grid = (string | null)[][];
export type Rec = Record<string, string | null>;

function cellText(v: ExcelJS.CellValue): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim() || null;
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("text" in v) return String(v.text).trim() || null;
    if ("error" in v) return null;
  }
  return String(v);
}

/** Read every worksheet into a grid of trimmed strings (null for empty). */
export async function readWorkbook(buf: ArrayBuffer): Promise<Map<string, Grid>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const out = new Map<string, Grid>();
  wb.eachSheet((ws) => {
    const grid: Grid = [];
    ws.eachRow({ includeEmpty: true }, (row, rowNo) => {
      const vals: (string | null)[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNo) => {
        vals[colNo - 1] = cellText(cell.value);
      });
      grid[rowNo - 1] = Array.from(vals, (x) => x ?? null);
    });
    out.set(ws.name.trim(), Array.from(grid, (r) => r ?? []));
  });
  return out;
}

/** Read a CSV file (comma or semicolon separated, quotes allowed) into a one-sheet "workbook". */
export function readCsv(text: string): Map<string, Grid> {
  const t = text.replace(/^\uFEFF/, "");
  const first = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const grid: Grid = [];
  let row: (string | null)[] = [], cell = "", quoted = false;
  const push = () => { const v = cell.trim(); row.push(v || null); cell = ""; };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) push();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      push(); grid.push(row); row = [];
    } else cell += ch;
  }
  if (cell || row.length) { push(); grid.push(row); }
  return new Map([["CSV", grid]]);
}

/** Excel (.xlsx) or CSV, decided by the file name. */
export async function readUpload(file: File): Promise<Map<string, Grid>> {
  return /\.csv$/i.test(file.name) ? readCsv(await file.text()) : readWorkbook(await file.arrayBuffer());
}

export const norm = (s: string | null | undefined) =>
  (s ?? "").toUpperCase().replace(/\s+/g, " ").trim();

/**
 * Find the first sheet + header row containing all `required` column groups.
 * Each group is a list of accepted header spellings; returns records keyed by the
 * first spelling of each group (canonical name), plus any other columns as-is.
 */
export function findTable(
  book: Map<string, Grid>,
  groups: Record<string, string[]>,
  required: string[],
  preferSheet?: RegExp,
): { sheet: string; rows: Rec[] } | null {
  const sheets = [...book.entries()].sort(([a], [b]) =>
    Number(preferSheet?.test(b) ?? 0) - Number(preferSheet?.test(a) ?? 0));
  for (const [sheet, grid] of sheets) {
    for (let h = 0; h < Math.min(grid.length, 15); h++) {
      const header = (grid[h] ?? []).map(norm);
      const idx: Record<string, number> = {};
      for (const [canon, names] of Object.entries(groups)) {
        const i = header.findIndex((x) => names.map(norm).includes(x));
        if (i >= 0) idx[canon] = i;
      }
      if (!required.every((r) => r in idx)) continue;
      const rows: Rec[] = [];
      for (let r = h + 1; r < grid.length; r++) {
        const row = grid[r] ?? [];
        if (row.every((c) => !c)) continue;
        const rec: Rec = {};
        header.forEach((name, j) => { if (name) rec[name] = row[j] ?? null; });
        for (const [canon, i] of Object.entries(idx)) rec[canon] = row[i] ?? null;
        rows.push(rec);
      }
      return { sheet, rows };
    }
  }
  return null;
}
