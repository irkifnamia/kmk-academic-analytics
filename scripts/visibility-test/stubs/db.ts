// Test stand-in for lib/db.ts: runs each query through psql (connection from the usual PGHOST / PGPORT / PGUSER / PGDATABASE settings).
import { execFileSync } from "node:child_process";
const lit = (v: unknown): string => Array.isArray(v) ? `ARRAY[${v.map(lit).join(", ")}]::text[]` : v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const sql = `set client_min_messages=warning;\nPREPARE x AS select coalesce(json_agg(t), '[]') from (${text}) t;\nEXECUTE x${params.length ? `(${params.map(lit).join(", ")})` : ""};`;
  const out = execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: sql, encoding: "utf8" });
  return JSON.parse(out.slice(out.indexOf("PREPARE") + 7).trim());
}
export const qc = q;
