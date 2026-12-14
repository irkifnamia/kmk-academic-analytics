import "server-only";
import { q } from "../db";
import { findTable, norm, type Grid } from "../importers/excel";
import type { User } from "../session";

export type DiagRow = { matric: string; subject: string; mark: number };
export type DiagParse = {
  summary: Record<string, number | string>;
  warnings: string[];
  rows: DiagRow[];
  /** Rows to save for each test (1–3) */
  byTest: Map<number, DiagRow[]>;
};

/** Who may upload diagnostics: admin (all), Ketua Unit (subjects of own unit), lecturer (own class + subject). */
export const canUploadDiag = (u: User) => u.role === "admin" || u.role === "ketua_unit" || u.role === "lecturer";

export const DIAG_COLUMNS = ["NO MATRIK", "NAMA", "KELAS", "KOD SUBJEK", "MARKAH (%)"];

/** Column spellings for each test in a combined file (one row per student × subject, a column per test). */
export const TEST_COLUMNS: Record<number, string[]> = {
  1: ["DIAGNOSTIK 1", "DIAGNOSTIK 1 (100)", "DIAGNOSTIK 1 (%)", "DIAGNOSTIC 1", "D1", "MARKAH D1"],
  2: ["DIAGNOSTIK 2", "DIAGNOSTIK 2 (100)", "DIAGNOSTIK 2 (%)", "DIAGNOSTIC 2", "D2", "MARKAH D2"],
  3: ["DIAGNOSTIK 3", "DIAGNOSTIK 3 (100)", "DIAGNOSTIK 3 (%)", "DIAGNOSTIC 3", "D3", "MARKAH D3",
      "ULTIMATE SPARK", "ULTIMATE SPARK (100)", "ULTIMATE SPARK (%)"],
};
export const MATRIC_COLUMNS = ["NO MATRIK", "NO. MATRIK", "MATRIK", "MATRIC", "MATRIC ID", "NO MATRIC"];
export const SUBJECT_COLUMNS = ["KOD SUBJEK", "SUBJEK", "KOD KURSUS", "SUBJECT"];
export const MARK_COLUMNS = ["MARKAH (%)", "MARKAH", "MARKAH %", "PERATUS", "%", "MARK"];

/** Words lecturers type in place of a mark: counted in the preview, never saved. */
function why(raw: string): string | null {
  const u = raw.toUpperCase();
  if (/^(TH|T\/H|MC|CUTI|SAKIT|TIDAK HADIR|ABSENT)\b/.test(u)) return "Tidak hadir / MC (TH, MC)";
  if (/KELUAR|PINDAH|BERHENTI|TARIK DIRI/.test(u)) return "Keluar / pindah / berhenti";
  if (/^#|ERROR|VALUE!|N\/A|REF!|DIV\/0/.test(u)) return "Ralat formula (#N/A, #VALUE!)";
  if (/^[-/.]+$/.test(u)) return "Tanda - atau / (dianggap kosong)";
  return null;
}

/**
 * Read a diagnostic file and keep only rows this user may write.
 * Two layouts: the template (one MARKAH (%) column for the test chosen), or a combined file with a column per test
 * (DIAGNOSTIK 1, DIAGNOSTIK 2, DIAGNOSTIK 3 / ULTIMATE SPARK). `test` 1–3 takes that test (its own column if the
 * file has one, else MARKAH); `test` 0 takes every test column the file has.
 * KOD SUBJEK as the 2-letter subject (SM) or a paper code (SM025). Marks 0–100, blank = skipped.
 */
export async function parseDiag(book: Map<string, Grid>, user: User, session: string, term: number, test: number): Promise<DiagParse> {
  const t = findTable(book,
    { matric: MATRIC_COLUMNS, subject: SUBJECT_COLUMNS, mark: MARK_COLUMNS, d1: TEST_COLUMNS[1], d2: TEST_COLUMNS[2], d3: TEST_COLUMNS[3] },
    ["matric", "subject"], /ALL.?MARKS|MARKAH|DIAG/i);
  const head = t?.rows[0] ?? {};
  const has = (k: string) => t !== null && t.rows.length > 0 && k in head;
  // Which column feeds which test
  const cols = new Map<number, string>();
  if (test === 0) { for (const k of [1, 2, 3]) if (has(`d${k}`)) cols.set(k, `d${k}`); }
  else if (has(`d${test}`)) cols.set(test, `d${test}`);
  else if (has("mark")) cols.set(test, "mark");
  if (!t || !cols.size)
    throw new Error(test === 0
      ? "Lajur NO MATRIK, KOD SUBJEK dan sekurang-kurangnya satu lajur DIAGNOSTIK 1 / DIAGNOSTIK 2 / DIAGNOSTIK 3 (ULTIMATE SPARK) tidak dijumpai."
      : "Lajur NO MATRIK, KOD SUBJEK dan MARKAH (%) tidak dijumpai. Guna templat.");

  // What this user may write in this semester: (class, subject) pairs, or a whole unit
  const enrol = new Map((await q<{ matric: string; class: string }>(
    `select matric, class from enrolment where session = $1 and term = $2`, [session, term])).map((r) => [r.matric, r.class]));
  const subjects = new Map((await q<{ code: string; unit: string | null }>(`select code, unit from subject where counted`)).map((r) => [r.code, r.unit]));
  const mine = user.role === "lecturer"
    ? new Set((await q<{ k: string }>(`select class || '|' || subject k from teaching where session = $1 and term = $2 and staff_id = $3`,
        [session, term, user.id])).map((r) => r.k))
    : null;

  const warnings: string[] = [];
  const warn = (m: string) => { if (warnings.length < 12) warnings.push(m); };
  const keep = new Map<number, Map<string, DiagRow>>([...cols.keys()].map((k) => [k, new Map()]));
  const skipped = new Map<number, Record<string, number>>([...cols.keys()].map((k) => [k, {}]));
  const skip = (k: number, reason: string) => { const s = skipped.get(k)!; s[reason] = (s[reason] ?? 0) + 1; };
  let unknown = 0, outside = 0, blank = 0;
  for (const r of t.rows) {
    const matric = norm(r.matric).replace(/\s/g, "");
    const subject = norm(r.subject).replace(/[^A-Z]/g, "").slice(0, 2);
    const raws = [...cols].map(([k, c]) => [k, (r[c] ?? "").toString().replace("%", "").replace(",", ".").trim()] as const);
    if (raws.every(([, v]) => !v)) { if (matric) blank++; continue; }
    const cls = enrol.get(matric);
    if (!cls || !subjects.has(subject)) { unknown++; warn(`${matric || "?"} ${subject}: pelajar atau subjek tidak dikenali untuk semester ini.`); continue; }
    const allowed = user.role === "admin" ? true
      : user.role === "ketua_unit" ? subjects.get(subject) === user.unit
      : mine!.has(`${cls}|${subject}`);
    if (!allowed) { outside++; warn(`${matric} (${cls}) ${subject}: di luar skop anda.`); continue; }
    for (const [k, raw] of raws) {
      if (!raw) continue;
      const mark = Number(raw);
      if (Number.isFinite(mark) && mark >= 0 && mark <= 100) { keep.get(k)!.set(`${matric}|${subject}`, { matric, subject, mark: Math.round(mark * 100) / 100 }); continue; }
      const w = why(raw);
      if (w) { skip(k, w); continue; }
      skip(k, "Markah tidak sah"); warn(`${matric} ${subject}${cols.size > 1 ? ` D${k}` : ""}: markah "${raw}" tidak sah (0–100).`);
    }
  }
  const byTest = new Map([...keep].map(([k, m]) => [k, [...m.values()]]));
  const all = [...byTest.values()].flat();
  const pre = (k: number) => (cols.size > 1 ? `D${k}: ` : "");
  return {
    byTest, warnings,
    rows: all,
    summary: {
      ...(cols.size > 1 ? { "Lajur dibaca": [...cols.keys()].map((k) => `D${k}`).join(", ") } : {}),
      ...Object.fromEntries([...byTest].map(([k, rows]) => [`${pre(k)}Akan disimpan`, rows.length])),
      "Akan disimpan": all.length,
      Subjek: new Set(all.map((r) => r.subject)).size, Kelas: new Set(all.map((r) => enrol.get(r.matric))).size,
      ...Object.fromEntries([...skipped].flatMap(([k, s]) => Object.entries(s).map(([why, n]) => [`${pre(k)}${why} (diabaikan)`, n]))),
      ...(blank ? { "Markah kosong (diabaikan)": blank } : {}),
      ...(unknown ? { "Pelajar/subjek tidak dikenali": unknown } : {}),
      ...(outside ? { "Di luar skop anda": outside } : {}),
    },
  };
}
