import ExcelJS from "exceljs";

export type Grid = (string | null)[][];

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

/** Rows as objects keyed by the header row (header row index default 0). */
export function records(grid: Grid, headerRow = 0): Record<string, string | null>[] {
  const header = (grid[headerRow] ?? []).map((h) => (h ?? "").trim().toUpperCase());
  const out: Record<string, string | null>[] = [];
  for (let i = headerRow + 1; i < grid.length; i++) {
    const row = grid[i] ?? [];
    if (row.every((c) => c === null || c === undefined)) continue;
    const rec: Record<string, string | null> = {};
    header.forEach((h, j) => {
      if (h) rec[h] = row[j] ?? null;
    });
    out.push(rec);
  }
  return out;
}
