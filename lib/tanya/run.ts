import "server-only";
import type { DatabaseError } from "pg";
import { headers } from "next/headers";
import { pool, q } from "../db";
import { seesDemo, realUser, type User } from "../session";
import { deviceOf } from "../track";
import { checkSql, cleanError, PERSON_SQL } from "./check";
import { scopedTables, wrapQuery } from "./tables";

/** A message for the person asking, in Malay; safe to show. */
export class TanyaError extends Error {
  constructor(message: string, public status = 400, public forAi?: string) { super(message); }
}

export type Answer = { columns: string[]; types: ("num" | "bool" | "text")[]; rows: unknown[][]; more: boolean };

let schemaCache: { at: number; names: string[] } | null = null;
/** Every schema name in the database: the query may not name any of them (it may only use the WITH-tables). */
async function schemaNames(): Promise<string[]> {
  if (!schemaCache || Date.now() - schemaCache.at > 3600_000) {
    schemaCache = { at: Date.now(), names: (await q<{ n: string }>(`select nspname as n from pg_namespace`)).map((r) => r.n) };
  }
  return schemaCache.names;
}

const NUM = new Set([20, 21, 23, 700, 701, 1700]);

/**
 * Run a query the AI (or the page, for a download) gave, as this user:
 * checked first, then run on the role-limited WITH-tables, in a read-only transaction, with a time limit and
 * no schema on the search path, and cut to `limit` rows.
 */
export async function runQuery(u: User, raw: string, limit: number): Promise<Answer> {
  const chk = checkSql(raw, await schemaNames());
  if (!chk.ok) throw new TanyaError(chk.error, 400, chk.error);
  const { cte, params } = scopedTables(u, await seesDemo());
  const c = await pool().connect();
  try {
    await c.query("begin transaction isolation level read committed read only");
    await c.query("set local statement_timeout = '10s'");
    await c.query("set local lock_timeout = '2s'");
    await c.query("set local search_path to tanya_tiada");
    const r = await c.query<unknown[]>({ text: wrapQuery(cte, chk.sql, limit), values: params, rowMode: "array" });
    const types = r.fields.map((f) => (NUM.has(f.dataTypeID) ? "num" : f.dataTypeID === 16 ? "bool" : "text") as Answer["types"][number]);
    const rows = r.rows.slice(0, limit).map((row) => row.map((v, i) => (v === null ? null : types[i] === "num" ? Number(v) : types[i] === "bool" ? v : String(v))));
    return { columns: r.fields.map((f) => f.name), types, rows, more: r.rows.length > limit };
  } catch (e) {
    if (e instanceof TanyaError) throw e;
    const err = e as DatabaseError;
    if (err.code === "57014") throw new TanyaError("Pertanyaan ini mengambil masa terlalu lama. Cuba soalan yang lebih kecil, contohnya satu sesi atau satu unit sahaja.", 400, "The query timed out after 10 seconds; write a simpler, faster query.");
    if (err.code && /^(42|22|21|23|2B|0A)/.test(err.code)) throw new TanyaError("KAAS tidak dapat menjalankan pertanyaan ini.", 400, cleanError(err.message, err.code));
    throw e;
  } finally {
    await c.query("rollback").catch(() => {});
    c.release();
  }
}

/**
 * Text that names a person: a student's matric number or name, or a lecturer's code or name.
 * Returns the first match (for the message), or null. Used on the question before it goes to the AI,
 * and on a report's figures before they go to the AI.
 */
export async function personIn(texts: string[]): Promise<string | null> {
  const t = [...new Set(texts.map((x) => x.trim()).filter((x) => x && x.length <= 600 && !/^-?[\d.,\s%]+$/.test(x)))].slice(0, 5000);
  if (!t.length) return null;
  const [hit] = await q<{ c: string }>(PERSON_SQL, [t]);
  return hit?.c ?? null;
}

/** Questions and reports each person may ask for in one day (Malaysia time), to keep the AI bill in check. */
export const DAILY_LIMIT = Math.max(1, Number(process.env.TANYA_HAD_SEHARI) || 50);
const PAGE = { soalan: "Tanya data: soalan", laporan: "Tanya data: laporan" } as const;

/** Count one AI call against today's limit for the person signed in, and record it in the usage log. */
export async function useQuota(u: User, kind: keyof typeof PAGE) {
  const real = (await realUser()) ?? u;
  const [{ n }] = await q<{ n: number }>(
    `select count(*)::int n from access_log where staff_id = $1 and page in ($2, $3)
       and at >= date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur'`,
    [real.id, PAGE.soalan, PAGE.laporan]);
  if (n >= DAILY_LIMIT) throw new TanyaError(`Had ${DAILY_LIMIT} soalan dan laporan sehari sudah dicapai. Cuba lagi esok.`, 429);
  const device = deviceOf((await headers()).get("user-agent"));
  await q(`insert into access_log (staff_id, kind, page, path, role, device) values ($1, 'view', $2, '/tanya', $3, $4)`,
    [real.id, PAGE[kind], u.role, device]);
}
