import "server-only";
import { qc as q } from "./db";
import type { Pupil, Subj } from "./excellence";
import { sistemName } from "./excellence";

/**
 * GLAM tab (Kecemerlangan page): how students who joined the GLAM programme for a subject did in that subject,
 * against the students of the same subject who did not join. The participant list is uploaded per session and
 * semester (Data → Peserta GLAM, table glam_participant); one row is one student in one subject.
 */

/** Grades best first; a move "up" is a better PSPM grade than TOV. */
const ORDER = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];
const ix = (g: string | null) => (g ? ORDER.indexOf(g) : -1);

/** listed = entries (student × subject) in the list; listedStudents = distinct students */
export type GlamList = { keys: Set<string>; listed: number; listedStudents: number; ng: Map<string, number> };

/** The participants of one session and semester ("matric|subject"), and the grade → NG scale for the progress chart. */
export async function loadGlam(session: string, term: number): Promise<GlamList> {
  const [rows, scale] = await Promise.all([
    q<{ k: string; m: string }>(`select matric || '|' || subject k, matric m from glam_participant where session = $1 and term = $2`, [session, term]),
    q<{ grade: string; ng: string }>(`select grade, ng from grade_scale`),
  ]);
  return { keys: new Set(rows.map((r) => r.k)), listed: rows.length, listedStudents: new Set(rows.map((r) => r.m)).size, ng: new Map(scale.map((s) => [s.grade, Number(s.ng)])) };
}

export type GlamEntry = { p: Pupil; s: Subj; glam: boolean };
export type Move = "naik" | "sama" | "turun";
/** TOV → PSPM: naik (better grade), sama, turun; null without a TOV. */
export const moveOf = (s: Subj): Move | null => {
  const t = ix(s.tov), g = ix(s.grade);
  if (t < 0 || g < 0) return null;
  return g < t ? "naik" : g === t ? "sama" : "turun";
};
/** Sasaran = one grade above TOV (TOV A: stays A), as in the grade matrix. */
const reachedEtr = (s: Subj) => { const t = ix(s.tov), g = ix(s.grade); return t >= 0 && g >= 0 && (g < t || (t === 0 && g === 0)); };

export type GroupStats = {
  n: number; withTov: number; naik: number; sama: number; turun: number; etr: number; a: number; tovA: number; kekalA: number;
  /** mean lonjakan (NG PSPM − NG TOV) over entries with both */
  lonjakan: number | null;
  /** mean NG at each step: TOV, D1, D2, D3, PSPM (only entries with that step) */
  steps: Record<"tov" | "d1" | "d2" | "d3" | "pspm", number | null>;
};
export const pctOf = (k: number, n: number) => (n ? (100 * k) / n : null);

export function stats(items: Subj[], ng: Map<string, number>): GroupStats {
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const stepMean = (pick: (s: Subj) => string | null) => mean(items.map(pick).filter((g): g is string => !!g && ng.has(g)).map((g) => ng.get(g)!));
  let naik = 0, sama = 0, turun = 0, etr = 0, a = 0, tovA = 0, kekalA = 0;
  for (const s of items) {
    const m = moveOf(s);
    if (m === "naik") naik++; else if (m === "sama") sama++; else if (m === "turun") turun++;
    if (reachedEtr(s)) etr++;
    if (s.grade === "A") a++;
    if (s.tov === "A") { tovA++; if (s.grade === "A") kekalA++; }
  }
  return {
    n: items.length, withTov: naik + sama + turun, naik, sama, turun, etr, a, tovA, kekalA,
    lonjakan: mean(items.filter((s) => s.score !== null).map((s) => Number(s.score))),
    steps: { tov: stepMean((s) => s.tov), d1: stepMean((s) => s.d1), d2: stepMean((s) => s.d2), d3: stepMean((s) => s.d3), pspm: stepMean((s) => s.grade) },
  };
}

export type GlamPair = { glam: GroupStats; non: GroupStats };
export type GlamAnalysis = {
  /** subjects with at least one GLAM participant among these students (the comparison covers these subjects only) */
  subjects: string[];
  entries: GlamEntry[];
  /** GLAM entries and the other students of the same subjects (narrowed to one subject when sub is set) */
  glam: GlamEntry[]; non: GlamEntry[];
  all: GlamPair;
  /** glam / nonGlam: distinct students behind the GLAM and bukan GLAM entries; other: the page's students with no GLAM subject (PNGS comparison) */
  students: { glam: number; nonGlam: number; other: number; pngsGlam: number | null; pngsOther: number | null; pngs350Glam: number; pngsNGlam: number };
  byTov: ({ tov: string } & GlamPair)[];
  /** Beza dengan TOV setara: GLAM minus non-GLAM within each subject × TOV grade both have, weighted by the GLAM count there; covered = GLAM entries compared */
  matched: { lonjakan: number | null; naik: number | null; covered: number };
  bySubject: ({ subject: string } & GlamPair)[];
  bySistem: ({ label: string; name: string } & GlamPair)[];
};

/**
 * base: the page's filtered students; units: the viewer's unit scope (null = all) — only these units' subjects count,
 * as with near misses; sub: one subject, or "" for every GLAM subject.
 */
export function glamAnalysis(base: Pupil[], list: GlamList, units: string[] | null, sub = ""): GlamAnalysis {
  const inUnit = (s: Subj) => !units || units.includes(s.unit ?? "");
  const entries: GlamEntry[] = base.flatMap((p) => p.subjects.filter(inUnit).map((s) => ({ p, s, glam: list.keys.has(`${p.matric}|${s.subject}`) })));
  const subjects = [...new Set(entries.filter((e) => e.glam).map((e) => e.s.subject))].sort();
  const inGlamSub = (e: GlamEntry) => subjects.includes(e.s.subject) && (!sub || e.s.subject === sub);
  const glam = entries.filter((e) => e.glam && inGlamSub(e));
  const non = entries.filter((e) => !e.glam && inGlamSub(e));
  const pair = (g: GlamEntry[], n: GlamEntry[]): GlamPair => ({ glam: stats(g.map((e) => e.s), list.ng), non: stats(n.map((e) => e.s), list.ng) });

  const byTov = ORDER.map((tov) => ({ tov, ...pair(glam.filter((e) => e.s.tov === tov), non.filter((e) => e.s.tov === tov)) }))
    .filter((r) => r.glam.n || r.non.n);
  // TOV setara: compare within each subject × TOV grade that both groups have (DM with no non-GLAM student is left out)
  let wl = 0, wn = 0, sl = 0, sn = 0, covered = 0;
  for (const subject of subjects) for (const tov of ORDER) {
    const gs = glam.filter((e) => e.s.subject === subject && e.s.tov === tov), ns = non.filter((e) => e.s.subject === subject && e.s.tov === tov);
    if (!gs.length || !ns.length) continue;
    const r = pair(gs, ns);
    covered += r.glam.n;
    if (r.glam.lonjakan !== null && r.non.lonjakan !== null) { wl += r.glam.n; sl += r.glam.n * (r.glam.lonjakan - r.non.lonjakan); }
    if (r.glam.withTov && r.non.withTov) { wn += r.glam.n; sn += r.glam.n * (100 * r.glam.naik / r.glam.withTov - 100 * r.non.naik / r.non.withTov); }
  }

  // Students: anyone with a GLAM subject in scope vs the rest of these students (PNGS is per student)
  const glamStudents = new Set(glam.map((e) => e.p.matric));
  const studentsIn = base.filter((p) => p.subjects.some(inUnit) && (!sub || p.subjects.some((s) => s.subject === sub)));
  const g = studentsIn.filter((p) => glamStudents.has(p.matric)), o = studentsIn.filter((p) => !glamStudents.has(p.matric));
  const meanPngs = (ps: Pupil[]) => { const v = ps.filter((p) => p.pngs !== null).map((p) => Number(p.pngs)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const gp = g.filter((p) => p.pngs !== null);

  const labels = [...new Set(glam.map((e) => e.p.aliran_label))].sort();
  return {
    subjects, entries, glam, non,
    all: pair(glam, non),
    students: { glam: g.length, nonGlam: new Set(non.map((e) => e.p.matric)).size, other: o.length, pngsGlam: meanPngs(g), pngsOther: meanPngs(o), pngs350Glam: gp.filter((p) => Number(p.pngs) >= 3.5).length, pngsNGlam: gp.length },
    byTov,
    matched: { lonjakan: wl ? sl / wl : null, naik: wn ? sn / wn : null, covered },
    bySubject: subjects.filter((x) => !sub || x === sub).map((subject) => ({ subject, ...pair(glam.filter((e) => e.s.subject === subject), non.filter((e) => e.s.subject === subject)) })),
    bySistem: labels.map((label) => ({ label, name: sistemName(label), ...pair(glam.filter((e) => e.p.aliran_label === label), non.filter((e) => e.p.aliran_label === label)) })),
  };
}

/** TOV × PSPM cells for components/GradeMatrix. */
export const matrixCells = (items: GlamEntry[]) => {
  const m = new Map<string, { tov: string | null; grade: string; n: number }>();
  for (const { s } of items) {
    if (!s.grade) continue;
    const k = `${s.tov ?? ""}|${s.grade}`;
    const c = m.get(k) ?? { tov: s.tov, grade: s.grade, n: 0 };
    c.n++; m.set(k, c);
  }
  return [...m.values()];
};

/** The named GLAM list for this viewer: only results they may see (seen = null: all), optionally one move. */
export function glamNamed(items: GlamEntry[], seen: Set<string> | null, move = "") {
  return items
    .filter((e) => !seen || seen.has(`${e.p.matric}|${e.s.subject}`))
    .filter((e) => !move || moveOf(e.s) === move)
    .sort((a, b) => a.p.class.localeCompare(b.p.class) || a.p.name.localeCompare(b.p.name) || a.s.subject.localeCompare(b.s.subject));
}

export const MOVE_LABEL: Record<Move, string> = { naik: "Naik", sama: "Sama", turun: "Turun" };

/** Flat rows for the GLAM list download. */
export function glamExportRows(items: GlamEntry[]) {
  return items.map(({ p, s }, i) => ({
    "Bil": i + 1, "No. Matrik": p.matric, "Nama": p.name, "Kelas": p.class, "Sistem": sistemName(p.aliran_label), "Jurusan": p.jurusan ?? "",
    "Subjek": s.subject, "TOV": s.tov ?? "", "Sasaran": s.etr ?? "", "D1": s.d1mark ?? "", "D2": s.d2mark ?? "", "D3": s.d3mark ?? "",
    "PSPM": s.grade ?? "", "Lonjakan": s.score ?? "", "Band": s.band ?? "", "TOV → PSPM": (() => { const m = moveOf(s); return m ? MOVE_LABEL[m] : ""; })(),
    "PNGS": p.pngs ?? "", "Pensyarah": s.lecNames,
  }));
}
