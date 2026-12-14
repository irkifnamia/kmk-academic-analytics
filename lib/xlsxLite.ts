/**
 * Small in-browser .xlsx reader for big workbooks: reads only the sheets asked for, with the browser's own
 * unzip (DecompressionStream), so a 14 MB progress workbook with 30 sheets does not need hundreds of MB.
 * Values come from each cell's cached result (formulas are not recalculated).
 */
export type LiteGrid = string[][];

type Entry = { name: string; method: number; size: number; offset: number };

function entries(buf: Uint8Array): Map<string, Entry> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory: last 0x06054b50 within the final 64 KB
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Fail ini bukan .xlsx yang sah.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Entry>();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    out.set(name, { name, method, size, offset });
    p += 46 + nl + xl + cl;
  }
  return out;
}

async function readEntry(buf: Uint8Array, e: Entry | undefined): Promise<string> {
  if (!e) return "";
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  const data = buf.subarray(start, start + e.size);
  if (e.method === 0) return new TextDecoder().decode(data);
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

const unxml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, k: string) =>
  k === "lt" ? "<" : k === "gt" ? ">" : k === "quot" ? '"' : k === "apos" ? "'" : k === "amp" ? "&"
    : String.fromCodePoint(k[1] === "x" || k[1] === "X" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)));

const colIndex = (ref: string) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };

/** Sheet names in workbook order, with the zip path of each. */
async function sheetPaths(buf: Uint8Array, zip: Map<string, Entry>): Promise<{ name: string; path: string }[]> {
  const wb = await readEntry(buf, zip.get("xl/workbook.xml"));
  const rels = await readEntry(buf, zip.get("xl/_rels/workbook.xml.rels"));
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1] ?? "", t = /\bTarget="([^"]+)"/.exec(m[0])?.[1] ?? "";
    return [id, t.startsWith("/") ? t.slice(1) : `xl/${t}`] as const;
  }));
  return [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: unxml(/\bname="([^"]*)"/.exec(m[0])?.[1] ?? ""),
    path: target.get(/\br:id="([^"]+)"/.exec(m[0])?.[1] ?? "") ?? "",
  }));
}

function parseSheet(xml: string, shared: string[], maxRows = Infinity): LiteGrid {
  const grid: LiteGrid = [];
  const rowRe = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  let m: RegExpExecArray | null, n = 0;
  while ((m = rowRe.exec(xml)) && n < maxRows) {
    n++;
    const rowNo = Number(/\br="(\d+)"/.exec(m[0])?.[1] ?? n);
    const row: string[] = [];
    for (const c of (m[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], body = c[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = "";
      if (type === "s") val = shared[Number(v)] ?? "";
      else if (type === "inlineStr") val = unxml([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
      else if (v !== undefined) val = unxml(v);
      row[ref ? colIndex(ref) : row.length] = val.trim();
    }
    grid[rowNo - 1] = Array.from(row, (x) => x ?? "");
  }
  return Array.from(grid, (r) => r ?? []);
}

/**
 * Open an .xlsx and return the first sheet whose header (within the first 15 rows) passes `wanted`.
 * Sheets named in `prefer` are tried first.
 */
export async function findSheet(file: File, wanted: (header: string[]) => boolean, prefer: RegExp): Promise<{ sheet: string; grid: LiteGrid } | null> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const zip = entries(buf);
  const ss = await readEntry(buf, zip.get("xl/sharedStrings.xml"));
  const shared = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
  const sheets = (await sheetPaths(buf, zip)).sort((a, b) => Number(prefer.test(b.name)) - Number(prefer.test(a.name)));
  for (const s of sheets) {
    const xml = await readEntry(buf, zip.get(s.path));
    const head = parseSheet(xml, shared, 15);
    if (head.some((r) => wanted(r))) return { sheet: s.name, grid: parseSheet(xml, shared) };
  }
  return null;
}
