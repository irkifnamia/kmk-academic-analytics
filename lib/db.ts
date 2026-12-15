import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __kasPool: Pool | undefined;
}

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = url.includes("host=/") || url.includes("localhost");
  return new Pool({
    connectionString: url,
    max: 5,
    ssl: local ? undefined : { rejectUnauthorized: true },
  });
}

export function pool(): Pool {
  if (!globalThis.__kasPool) globalThis.__kasPool = makePool();
  return globalThis.__kasPool;
}

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const t0 = Date.now();
  const res = await pool().query<T>(text, params);
  if (process.env.KAS_QLOG) console.log(`[q] ${Date.now() - t0}ms ${text.replace(/\s+/g, " ").slice(0, 140)}`);
  return res.rows;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Cached read for the analysis pages. Results are shared between visitors and kept until the data changes:
 * every upload, delete or staff change calls dataChanged(), which clears them all at once.
 * Only for queries whose rows hold plain values (no Date objects), because cached rows are stored as JSON.
 */
import { unstable_cache, revalidateTag } from "next/cache";
export const DATA_TAG = "kas-data";
/** Bump when data is changed outside the app (e.g. an SQL migration), so old cached results are not reused. */
const CACHE_VERSION = "2026-12-15c";
export async function qc<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  return unstable_cache(() => q<T>(text, params), ["qc", CACHE_VERSION, text, JSON.stringify(params)], { tags: [DATA_TAG], revalidate: 86400 })();
}
/** Call after any change to results, diagnostics, staff or settings so every page recalculates. */
export function dataChanged() {
  try { revalidateTag(DATA_TAG, { expire: 0 }); } catch { /* outside a request: nothing cached to clear */ }
}
