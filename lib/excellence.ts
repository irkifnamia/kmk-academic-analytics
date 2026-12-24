import "server-only";
import { pick, picks } from "./multi";
import { qc as q } from "./db";
import { SISTEM, SISTEM_ORDER } from "./awards";
import { resultScope, unrestricted } from "./students";
import { GAB, type Gab } from "./unit";
import type { User } from "./session";

/** JK Kecemerlangan: every student's four subjects in one PSPM, with grade combinations and near misses. */
export type Subj = {
  subject: string; unit: string | null; grade: string | null; point: number | null; tov: string | null; tovPoint: number | null; lecCodes: string; lecNames: string; hidden?: boolean;
  etr: string | null; score: string | null; band: string | null; d1: string | null; d1mark: string | null; d2: string | null; d2mark: string | null; d3: string | null; d3mark: string | null;
};
export type Pupil = {
  matric: string; name: string; class: string; aliran_label: string; programme: string; jurusan: string | null; pngs: string | null; pngk: string | null;
  subjects: Subj[]; combo: string; key: number[]; tovCombo: string | null; tovKey: number[] | null;
};
/** Near-miss basis: TOV (intake), Diagnostik 1, 2 or 3 (this semester's tests, grade from the mark) or the PSPM result. */
export const BASES = ["tov", "d1", "d2", "d3", "pspm"] as const;
export type Basis = (typeof BASES)[number];
export const BASIS_LABEL: Record<Basis, string> = { tov: "TOV", d1: "D1", d2: "D2", d3: "D3", pspm: "PSPM" };
/** A subject's grade on this basis (diagnostik: the grade of the mark, as on the Diagnostik pages). */
export const basisGrade = (s: Subj, b: Basis) => (b === "tov" ? s.tov : b === "pspm" ? s.grade : s[b]);
/** The diagnostik mark behind the grade (null for TOV and PSPM). */
export const basisMark = (s: Subj, b: Basis) => (b === "d1" ? s.d1mark : b === "d2" ? s.d2mark : b === "d3" ? s.d3mark : null);

const ORDER = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];

/** "3A 1A-" style label: grade counts, best grade first. */
export function comboOf(grades: string[]) {
  const c = new Map<string, number>();
  for (const g of grades) c.set(g, (c.get(g) ?? 0) + 1);
  return ORDER.filter((g) => c.has(g)).map((g) => `${c.get(g)}${g}`).join(" ");
}
/** Sort key: points best-first; compares lexicographically so 4A > 3A 1A- > 3A 1B+ > ... > 4F. */
const keyOf = (points: number[]) => [...points].sort((a, b) => b - a);
export const cmpKey = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (b[i] ?? -1) - (a[i] ?? -1); return 0; };

export async function loadPupils(session: string, term: number): Promise<Pupil[]> {
  const rows = await q<{
    matric: string; student_name: string; class: string; aliran_label: string; programme: string; jurusan: string | null; pngs: string | null; pngk: string | null;
    subject: string; unit: string | null; grade: string | null; point: number | null; tov_grade: string | null; tov_point: number | null; codes: string | null; names: string | null;
    etr_grade: string | null; score: string | null; band: string | null; d1: string | null; d1mark: string | null; d2: string | null; d2mark: string | null; d3: string | null; d3mark: string | null;
  }>(
    `with lec as (
       select l.matric, l.subject, string_agg(distinct st.code, ' / ') codes, string_agg(distinct st.name, ' / ') names
       from v_lecturer l join staff st on st.id = l.staff_id where l.session = $1 and l.term = $2 group by 1, 2)
     select r.matric, r.student_name, r.class, r.aliran_label, r.programme, r.jurusan, t.pngs, t.pngk, r.subject, r.unit, r.grade, r.point,
            r.tov_grade, gs.point tov_point, lec.codes, lec.names, r.etr_grade, r.score, r.band,
            d1.grade d1, d1.mark d1mark, d2.grade d2, d2.mark d2mark, d3.grade d3, d3.mark d3mark
     from v_result r
     left join v_diag d1 on d1.session = r.session and d1.term = r.term and d1.test = 1 and d1.matric = r.matric and d1.subject = r.subject
     left join v_diag d2 on d2.session = r.session and d2.term = r.term and d2.test = 2 and d2.matric = r.matric and d2.subject = r.subject
     left join v_diag d3 on d3.session = r.session and d3.term = r.term and d3.test = 3 and d3.matric = r.matric and d3.subject = r.subject
     left join lec on lec.matric = r.matric and lec.subject = r.subject
     left join grade_scale gs on gs.grade = r.tov_grade
     left join student_term t on t.session = r.session and t.term = r.term and t.matric = r.matric
     where r.session = $1 and r.term = $2
     order by r.matric, r.subject`, [session, term]);

  const by = new Map<string, Pupil>();
  for (const r of rows) {
    let p = by.get(r.matric);
    if (!p) by.set(r.matric, p = { matric: r.matric, name: r.student_name, class: r.class, aliran_label: r.aliran_label, programme: r.programme, jurusan: r.jurusan, pngs: r.pngs, pngk: r.pngk, subjects: [], combo: "", key: [], tovCombo: null, tovKey: null });
    p.subjects.push({ subject: r.subject, unit: r.unit, grade: r.grade, point: r.point, tov: r.tov_grade, tovPoint: r.tov_point, lecCodes: r.codes ?? "", lecNames: r.names ?? "",
      etr: r.etr_grade, score: r.score, band: r.band, d1: r.d1, d1mark: r.d1mark, d2: r.d2, d2mark: r.d2mark, d3: r.d3, d3mark: r.d3mark });
  }
  const out = [...by.values()].filter((p) => p.subjects.every((s) => s.grade));
  for (const p of out) {
    p.combo = comboOf(p.subjects.map((s) => s.grade!));
    p.key = keyOf(p.subjects.map((s) => s.point ?? 0));
    if (p.subjects.every((s) => s.tov)) {
      p.tovCombo = comboOf(p.subjects.map((s) => s.tov!));
      p.tovKey = keyOf(p.subjects.map((s) => s.tovPoint ?? 0));
    }
  }
  return out.sort((a, b) => cmpKey(a.key, b.key) || Number(b.pngs ?? 0) - Number(a.pngs ?? 0) || a.name.localeCompare(b.name));
}

/** Near miss: exactly three A and one subject below A, judged on TOV (intake), D1, D2, D3 or the PSPM result. All four subjects need a grade on that basis. */
export function nearMiss(p: Pupil, basis: Basis): Subj | null {
  const g = (s: Subj) => basisGrade(s, basis);
  if (p.subjects.length !== 4 || p.subjects.some((s) => !g(s))) return null;
  const notA = p.subjects.filter((s) => g(s) !== "A");
  return notA.length === 1 ? notA[0] : null;
}

export type Filter = { sis: string; prog: string; combo: string; cls: string; basis: Basis; nmsub: string; jab: string; unit: string; jur: string };

/** sis, jab, unit, jur and cls may each hold several choices, comma-separated (empty = all). combo and nmsub are one row picked from a list. */
export function parseFilter(sp: Record<string, string | string[] | undefined>): Filter {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return {
    sis: pick(sp.sis, SISTEM_ORDER), prog: pick(sp.prog, ["SDS", "SES"]),
    combo: one(sp.combo), cls: picks(sp.cls).join(","),
    basis: (BASES as readonly string[]).includes(one(sp.basis)) ? (one(sp.basis) as Basis) : "tov",
    nmsub: one(sp.nmsub),
    jab: picks(sp.jab).join(","), unit: picks(sp.unit).join(","), jur: picks(sp.jur).join(","),
  };
}
const has = (list: string, v: string | null | undefined) => !list || picks(list).includes(v ?? "");

/**
 * units: the viewer's units (null = all). Unit members see students who take at least one of their unit's subjects,
 * and near misses only where the subject that is not A belongs to their unit.
 */
export function applyFilter(all: Pupil[], f: Filter, units: string[] | null = null) {
  const inUnit = (s: Subj) => !units || units.includes(s.unit ?? "");
  const base = all.filter((p) => has(f.sis, p.aliran_label) && has(f.prog, p.programme) && has(f.jur, p.jurusan) && has(f.cls, p.class) && p.subjects.some(inUnit));
  const list = base.filter((p) => !f.combo || p.combo === f.combo);
  const near = base.map((p) => ({ p, miss: nearMiss(p, f.basis) })).filter((x): x is { p: Pupil; miss: Subj } => !!x.miss && inUnit(x.miss));
  const nearShown = near.filter((x) => !f.nmsub || x.miss.subject === f.nmsub);
  return { base, list, near, nearShown };
}

export const sistemName = (a: string) => SISTEM[a] ?? a;

/** Units and their jabatan, limited to what the viewer may see (viewer = null: all). */
export async function unitChoices(viewer: string[] | null) {
  const rows = await q<{ code: string; jabatan: string | null }>(`select code, jabatan from unit order by jabatan, code`);
  return rows.filter((r) => !viewer || viewer.includes(r.code));
}

/**
 * The units a filter narrows to: the chosen unit, else the chosen jabatan's units, always within the viewer's own scope.
 * Same rule as unit members' scope: students taking at least one of these subjects; near misses only in these units.
 */
export function effectiveUnits(viewer: string[] | null, f: Filter, choices: { code: string; jabatan: string | null }[]): string[] | null {
  const sel = f.unit ? picks(f.unit) : f.jab ? choices.filter((c) => picks(f.jab).includes(c.jabatan ?? "")).map((c) => c.code) : null;
  if (!sel) return viewer;
  return viewer ? sel.filter((u) => viewer.includes(u)) : sel;
}

/**
 * Which results this viewer may see by name (same rule as the rest of the site, see lib/students.ts):
 * null = all; otherwise the set of "matric|subject" keys they may see.
 */
export async function seenResults(session: string, term: number, u: User): Promise<Set<string> | null> {
  if (unrestricted(u)) return null;
  const rs = resultScope(u, 3, { session: "r.session", matric: "r.matric", subject: "r.subject" });
  const rows = await q<{ k: string }>(
    `select r.matric || '|' || r.subject k from v_result r where r.session = $1 and r.term = $2 and ${rs.sql}`, [session, term, ...rs.params]);
  return new Set(rows.map((r) => r.k));
}

export type Shown = Pupil & { full: boolean; gab: Gab };
/** PSPM category, as on the Unit page: 4A, 3A (near miss) or any other set of four (shown as the combination itself). */
export const gabOf = (p: Pupil): Gab => {
  const a = p.subjects.filter((s) => s.grade === "A").length;
  return p.subjects.length === 4 && a === 4 ? "4a" : p.subjects.length === 4 && a === 3 ? "3a" : "lain";
};
export const gabLabel = (p: Shown) => (p.full ? p.combo : GAB[p.gab] || "—");

/**
 * A row as this viewer may see it. Subjects they may not see lose their grade, TOV and lecturer;
 * the full combination (e.g. "3A 1B+") is kept only when all four subjects are visible, otherwise only the category.
 */
export function shown(p: Pupil, seen: Set<string> | null): Shown {
  if (!seen) return { ...p, full: true, gab: gabOf(p) };
  const subjects = p.subjects.map((s) => seen.has(`${p.matric}|${s.subject}`) ? s
    : { ...s, grade: null, point: null, tov: null, tovPoint: null, lecCodes: "", lecNames: "", hidden: true,
        etr: null, score: null, band: null, d1: null, d1mark: null, d2: null, d2mark: null, d3: null, d3mark: null });
  const full = subjects.every((s) => !s.hidden);
  return { ...p, subjects, full, gab: gabOf(p), combo: full ? p.combo : "", tovCombo: full ? p.tovCombo : null };
}

const GAB_ORDER: Gab[] = ["4a", "3a", "lain"];
/**
 * The named student list for this viewer. A restricted viewer (Ketua Unit) sees every student who takes their unit's subjects,
 * but a list picked by combination names only students whose four subjects they may all see (the combination would show the rest),
 * and rows are ordered by category and PNGS instead of the full combination.
 */
export function namedList(list: Pupil[], f: Filter, seen: Set<string> | null) {
  const rows = list.map((p) => shown(p, seen));
  if (!seen) return { rows, unnamed: 0 };
  const named = f.combo ? rows.filter((r) => r.full) : rows;
  named.sort((a, b) => GAB_ORDER.indexOf(a.gab) - GAB_ORDER.indexOf(b.gab) || Number(b.pngs ?? 0) - Number(a.pngs ?? 0) || a.name.localeCompare(b.name));
  return { rows: named, unnamed: rows.length - named.length };
}
/** Near misses for this viewer: only where they may see the subject that is not A; other subjects masked. */
export function namedNear(items: { p: Pupil; miss: Subj }[], seen: Set<string> | null) {
  return items.filter(({ p, miss }) => !seen || seen.has(`${p.matric}|${miss.subject}`)).map(({ p, miss }) => ({ p: shown(p, seen), miss }));
}

/** Flat rows for CSV / Excel / PDF downloads. Near-miss rows add the subject that is not A. */
export function exportRows(items: { p: Shown; miss?: Subj }[], basis?: Basis) {
  return items.map(({ p, miss }, i) => {
    const row: Record<string, string | number> = {
      "Bil": i + 1, "No. Matrik": p.matric, "Nama": p.name, "Kelas": p.class, "Sistem": sistemName(p.aliran_label),
      "Jurusan": p.jurusan ?? "", "PNGS": p.pngs ?? "", "PNGK": p.pngk ?? "", "Gabungan PSPM": gabLabel(p), "Gabungan TOV": p.tovCombo ?? "",
    };
    if (miss) {
      // The chosen basis first, then TOV and PSPM (a diagnostik basis also gives its mark)
      const b = basis ?? "pspm";
      const col = (x: Basis) => (x === "pspm" ? "Gred PSPM subjek itu" : `${BASIS_LABEL[x]} subjek itu`);
      row["Subjek bukan A"] = miss.subject;
      for (const x of [b, ...(["tov", "pspm"] as const).filter((x) => x !== b)]) row[col(x)] = basisGrade(miss, x) ?? "";
      if (basisMark(miss, b) !== null) row[`Markah ${BASIS_LABEL[b]} subjek itu`] = basisMark(miss, b)!;
      row["Pensyarah subjek itu"] = miss.lecNames;
    }
    p.subjects.forEach((s, j) => {
      row[`Subjek ${j + 1}`] = s.subject; row[`TOV ${j + 1}`] = s.tov ?? ""; row[`Sasaran ${j + 1}`] = s.etr ?? "";
      row[`D1 ${j + 1}`] = s.d1mark ?? ""; row[`D2 ${j + 1}`] = s.d2mark ?? ""; row[`D3 ${j + 1}`] = s.d3mark ?? "";
      row[`Gred ${j + 1}`] = s.hidden ? "tidak dipaparkan" : s.grade ?? ""; row[`Lonjakan ${j + 1}`] = s.score ?? ""; row[`Band ${j + 1}`] = s.band ?? "";
      row[`Pensyarah ${j + 1}`] = s.lecNames;
    });
    return row;
  });
}
