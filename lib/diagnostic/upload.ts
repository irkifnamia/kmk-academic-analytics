import "server-only";
import { q } from "../db";
import { findTable, norm, type Grid } from "../importers/excel";
import type { User } from "../session";

export type DiagRow = { matric: string; subject: string; mark: number };
export type DiagParse = {
  summary: Record<string, number | string>;
  warnings: string[];
  rows: DiagRow[];
};

/** Who may upload diagnostics: admin (all), Ketua Unit (subjects of own unit), lecturer (own class + subject). */
export const canUploadDiag = (u: User) => u.role === "admin" || u.role === "ketua_unit" || u.role === "lecturer";

export const DIAG_COLUMNS = ["NO MATRIK", "NAMA", "KELAS", "KOD SUBJEK", "MARKAH (%)"];

/**
 * Read a diagnostic file and keep only rows this user may write.
 * Accepts KOD SUBJEK as the 2-letter subject (SM) or a paper code (SM025). Marks 0–100, blank = skipped.
 */
export async function parseDiag(book: Map<string, Grid>, user: User, session: string, term: number): Promise<DiagParse> {
  const t = findTable(book,
    { matric: ["NO MATRIK", "NO. MATRIK", "MATRIK", "MATRIC", "MATRIC ID", "NO MATRIC"],
      subject: ["KOD SUBJEK", "SUBJEK", "KOD KURSUS", "SUBJECT"],
      mark: ["MARKAH (%)", "MARKAH", "MARKAH %", "PERATUS", "%", "MARK"] },
    ["matric", "subject", "mark"]);
  if (!t) throw new Error("Lajur NO MATRIK, KOD SUBJEK dan MARKAH (%) tidak dijumpai. Guna templat.");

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
  let blank = 0, bad = 0, unknown = 0, outside = 0;
  const keep = new Map<string, DiagRow>();
  for (const r of t.rows) {
    const matric = norm(r.matric).replace(/\s/g, "");
    const subject = norm(r.subject).replace(/[^A-Z]/g, "").slice(0, 2);
    const raw = (r.mark ?? "").toString().replace("%", "").replace(",", ".").trim();
    if (!matric && !raw) continue;
    if (!raw) { blank++; continue; }
    const mark = Number(raw);
    if (!Number.isFinite(mark) || mark < 0 || mark > 100) { bad++; warn(`${matric || "?"} ${subject}: markah "${raw}" tidak sah (0–100).`); continue; }
    const cls = enrol.get(matric);
    if (!cls || !subjects.has(subject)) { unknown++; warn(`${matric} ${subject}: pelajar atau subjek tidak dikenali untuk semester ini.`); continue; }
    const allowed = user.role === "admin" ? true
      : user.role === "ketua_unit" ? subjects.get(subject) === user.unit
      : mine!.has(`${cls}|${subject}`);
    if (!allowed) { outside++; warn(`${matric} (${cls}) ${subject}: di luar skop anda.`); continue; }
    keep.set(`${matric}|${subject}`, { matric, subject, mark: Math.round(mark * 100) / 100 });
  }
  const rows = [...keep.values()];
  const classes = new Set(rows.map((r) => enrol.get(r.matric)));
  return {
    rows, warnings,
    summary: {
      "Akan disimpan": rows.length, Subjek: new Set(rows.map((r) => r.subject)).size, Kelas: classes.size,
      ...(blank ? { "Markah kosong (diabaikan)": blank } : {}),
      ...(bad ? { "Markah tidak sah": bad } : {}),
      ...(unknown ? { "Pelajar/subjek tidak dikenali": unknown } : {}),
      ...(outside ? { "Di luar skop anda": outside } : {}),
    },
  };
}
