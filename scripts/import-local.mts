// Usage: DATABASE_URL=... tsx scripts/import-local.ts master <file> <session> | pspm <file>
import { readFileSync } from "node:fs";
import { readWorkbook } from "../lib/importers/excel";
import { parsePspm } from "../lib/importers/pspm";
import { parseMaster } from "../lib/importers/master";
import { commitPspm, commitMaster } from "../lib/importers/commit";
import { q, pool } from "../lib/db";

const [kind, file, session] = process.argv.slice(2);
const buf = readFileSync(file);
const book = await readWorkbook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
if (kind === "pspm") {
  const known = new Set((await q<{ code: string }>("select code from aliran")).map((r) => r.code));
  const p = parsePspm(book, known);
  console.log(JSON.stringify(await commitPspm(p, "script"), null, 1));
} else {
  const m = parseMaster(book);
  console.log(JSON.stringify(await commitMaster(m, session, "script"), null, 1));
}
await pool().end();
