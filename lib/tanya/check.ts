/**
 * Tanya data: checks on the query the AI writes, before KAAS runs it.
 * One of several layers (see lib/tanya/run.ts): the query also runs in a read-only transaction, with a time limit,
 * against role-limited tables only (lib/tanya/tables.ts), with no schema on the search path.
 * Pure functions with no database access, so scripts/visibility-test can run them.
 */

/** Most rows a report (laporan) may be written from. */
export const REPORT_ROWS = 200;

/** Columns that name a person. A report (laporan) may count them but never show them. */
export const PERSON_COLS = ["no_matrik", "nama_pelajar", "kod_pensyarah", "nama_pensyarah"];

/** Functions the query may call. Anything else (pg_sleep, set_config, dblink, current_setting ...) is refused. */
const FUNCS = new Set(`count sum avg min max round coalesce nullif greatest least abs ceil ceiling floor trunc
  stddev stddev_pop stddev_samp variance var_pop var_samp percentile_cont percentile_disc mode
  rank dense_rank row_number ntile lag lead first_value last_value cume_dist percent_rank
  upper lower initcap length char_length substring substr left right trim btrim ltrim rtrim concat concat_ws replace
  split_part string_agg array_agg to_char to_number bool_and bool_or every corr regr_slope extract date_part date_trunc
  power sqrt mod sign position strpos lpad rpad numeric decimal varchar char int integer float array unnest`.split(/\s+/));
/** SQL words that may stand before "(" without being a function. */
const KEYWORDS = new Set(`in exists any all some values over filter within group by as from join on and or not select cast
  where having then else when case distinct lateral union intersect except between like ilike is row partition order
  using with limit offset fetch first`.split(/\s+/));
/** Words that would change data, settings or the session, or reach outside the tables given. */
const DENY = new Set(`insert update delete merge drop alter create grant revoke truncate copy call do execute prepare deallocate
  set reset show listen notify unlisten lock vacuum analyze analyse refresh comment security into cluster reindex discard load
  import checkpoint savepoint rollback commit begin start transaction table information_schema public current_setting`.split(/\s+/));

export type Check = { ok: true; sql: string } | { ok: false; error: string };

/** Replace each '...' literal with '' so words inside it are not read as SQL (no backslashes are allowed, see below). */
export function stripLiterals(sql: string): string {
  return sql.replace(/'(?:[^']|'')*'/g, "''");
}

/**
 * Is this one plain read query on the given tables? schemas: every schema name in the database (refused if named).
 * Returns the query trimmed of a trailing semicolon.
 */
export function checkSql(raw: string, schemas: string[] = []): Check {
  let sql = (raw ?? "").trim().replace(/;\s*$/, "").trim();
  if (!sql) return { ok: false, error: "Tiada pertanyaan." };
  if (sql.length > 6000) return { ok: false, error: "Pertanyaan terlalu panjang." };
  // Characters that open other quoting or comments: refused outright, so the literal stripping below cannot be fooled.
  for (const [ch, why] of [[";", "lebih daripada satu arahan"], ["\\", "garis condong terbalik"], ["$", "tanda $"], ['"', "tanda petik berganda (guna nama lajur biasa, contoh jumlah_pelajar)"]] as const) {
    if (sql.includes(ch)) return { ok: false, error: `Pertanyaan tidak dibenarkan: ${why}.` };
  }
  if ((sql.match(/'/g) ?? []).length % 2) return { ok: false, error: "Tanda petik tidak seimbang." };
  const code = stripLiterals(sql).toLowerCase();
  if (code.includes("--") || code.includes("/*")) return { ok: false, error: "Komen tidak dibenarkan dalam pertanyaan." };
  if (!/^(select|with)\b/.test(code)) return { ok: false, error: "Hanya pertanyaan SELECT dibenarkan." };
  if (/\bfor\s+(update|share|no\s+key|key)\b/.test(code)) return { ok: false, error: "FOR UPDATE/SHARE tidak dibenarkan." };
  const banned = new Set(schemas.map((s) => s.toLowerCase()));
  for (const w of code.match(/[a-z_][a-z0-9_]*/g) ?? []) {
    if (DENY.has(w)) return { ok: false, error: `Perkataan "${w}" tidak dibenarkan.` };
    if (w.startsWith("pg_")) return { ok: false, error: "Jadual sistem tidak dibenarkan." };
    if (banned.has(w)) return { ok: false, error: `Skema "${w}" tidak dibenarkan; guna jadual yang diberi sahaja.` };
  }
  for (const m of code.matchAll(/([a-z_][a-z0-9_]*)\s*\(/g)) {
    const f = m[1];
    if (!FUNCS.has(f) && !KEYWORDS.has(f)) return { ok: false, error: `Fungsi "${f}" tidak dibenarkan.` };
  }
  return { ok: true, sql };
}

/**
 * May this query's answer go into a report (laporan)? A report sees totals only: the query may count people
 * (count(no_matrik), count(distinct nama_pelajar)) but not list them. Checked again on the answer itself (lib/tanya/run.ts).
 */
export function checkAggregateSql(sql: string): Check {
  let code = stripLiterals(sql).toLowerCase();
  const col = PERSON_COLS.join("|");
  code = code.replace(new RegExp(`count\\s*\\(\\s*(distinct\\s+)?([a-z_][a-z0-9_]*\\.)?(${col})\\s*\\)`, "g"), "count(x)");
  code = code.replace(/count\s*\(\s*\*\s*\)/g, "count(x)");
  for (const c of PERSON_COLS) if (new RegExp(`\\b${c}\\b`).test(code)) return { ok: false, error: "Jawapan ini menyenaraikan pelajar atau pensyarah. Laporan hanya ditulis daripada jumlah dan peratus." };
  if (/\bselect\s+(distinct\s+)?\*|,\s*\*\s*(,|from\b)|\.\s*\*/.test(code)) return { ok: false, error: "Laporan tidak boleh ditulis daripada jawapan yang mengambil semua lajur (*)." };
  if (/::\s*(text|varchar|json|jsonb|record)\b|\b(row|array_agg|string_agg)\s*\(/.test(code)) return { ok: false, error: "Laporan hanya ditulis daripada jumlah dan peratus." };
  return { ok: true, sql };
}

/** A database error made safe to show the AI: only an identifier may stay in quotes, other quoted text (values) is hidden. */
export function cleanError(message: string, code?: string): string {
  const keepIds = !!code && code.startsWith("42");
  return message
    .replace(/"([^"]*)"/g, (_m, s: string) => (keepIds && /^[a-z_][a-z0-9_]{0,40}$/i.test(s) ? `"${s}"` : '"…"'))
    .replace(/'[^']*'/g, "'…'")
    .slice(0, 300);
}

/**
 * SQL that finds the first text ($1 = text[]) naming a person: a student's matric number or name, or a lecturer's
 * name or code. Short names do not count, a code counts only as a whole word, and site terms and subject codes never count.
 */
export const PERSON_SQL = `select c from unnest($1::text[]) c
  where exists (select 1 from student s where length(s.matric) >= 5 and strpos(upper(c), upper(s.matric)) > 0)
     or exists (select 1 from student s where length(s.name) >= 6 and strpos(upper(c), upper(s.name)) > 0)
     or exists (select 1 from staff s where s.role <> 'admin' and length(s.name) >= 6 and strpos(upper(c), upper(s.name)) > 0)
     or exists (select 1 from staff s, regexp_split_to_table(upper(c), '[^A-Z0-9]+') w where s.role <> 'admin' and w = upper(s.code)
                  and w not in ('SPM', 'PSPM', 'TOV', 'ETR', 'SDS', 'SES', 'KMK', 'BMKPM', 'PNGS', 'PNGK', 'XPRO', 'HEP', 'PDP', 'SQL', 'PDF')
                  and not exists (select 1 from subject x where upper(x.code) = w))
  limit 1`;
