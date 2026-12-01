import { records, type Grid } from "./excel";
import { GRADE_NG } from "./pspm";

export type MasterParse = {
  kind: "master";
  profiles: { matric: string; name: string; gender: string | null; bumi: string | null }[];
  tov: { matric: string; subject: string; grade: string }[];
  classes: { code: string; jurusan: string }[];
  teaching: { term: number; class: string; subject: string; lecturer: string }[];
  benchmarks: { term: number; aliran_label: string; subject: string; ng_kmk: number | null; ng_bmkpm: number | null }[];
  warnings: string[];
};

function find(book: Map<string, Grid>, ...names: string[]): Grid | undefined {
  for (const n of names) {
    for (const [k, v] of book) if (k.toUpperCase().replace(/\s+/g, " ") === n) return v;
  }
  return undefined;
}

/** Codes used in REF 4 that mean another subject. RT = CT (Sains Komputer, Semester 1). */
const SUBJECT_ALIAS: Record<string, string> = { RT: "CT" };

const up = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();
const numOrNull = (s: string | null | undefined) => {
  const n = Number(s);
  return s !== null && s !== undefined && s !== "" && Number.isFinite(n) ? n : null;
};

/** Parse the DATASET_MAD master workbook (A, REF 1, REF 3, REF 4, REF 5). */
export function parseMaster(book: Map<string, Grid>): MasterParse {
  const out: MasterParse = { kind: "master", profiles: [], tov: [], classes: [], teaching: [], benchmarks: [], warnings: [] };

  const ref1 = find(book, "(REF 1)");
  if (ref1) {
    for (const r of records(ref1)) {
      const matric = up(r["NO MATRIK"]);
      if (!matric) continue;
      out.profiles.push({
        matric, name: (r["NAMA"] ?? "").trim(),
        gender: up(r["JANTINA"]) || null,
        bumi: up(r["SATUS BUMI"] ?? r["STATUS BUMI"]) || null,
      });
    }
  } else out.warnings.push("Sheet (REF 1) not found — no gender / Bumi data.");

  const a = find(book, "A");
  if (a) {
    let bad = 0;
    for (const r of records(a)) {
      if (up(r["UJIAN"]) !== "TOV SEM 1") continue;
      const matric = up(r["NO MATRIK"]), subject = up(r["SUBJEK"]), grade = up(r["GRED"]);
      if (!matric || !subject || !grade) continue;
      if (!(grade in GRADE_NG)) { bad++; continue; }
      out.tov.push({ matric, subject, grade });
    }
    if (bad) out.warnings.push(`${bad} TOV rows had a grade outside the PSPM scale and were skipped.`);
  } else out.warnings.push("Sheet A not found — no TOV.");

  const ref3 = find(book, "(REF 3)");
  if (ref3)
    for (const r of records(ref3)) {
      const code = up(r["KELAS"]);
      if (code) out.classes.push({ code, jurusan: up(r["JURUSAN"]) });
    }

  const ref4 = find(book, "(REF 4)");
  if (ref4) {
    for (const r of records(ref4)) {
      const sem = Number(r["SEM"]);
      if (sem !== 1 && sem !== 2) continue; // SEM 0 is a copy used for TOV in Power BI
      const raw = up(r["KODSUB"] ?? r["SUBJEK"]);
      const cls = up(r["KELAS"]), subject = SUBJECT_ALIAS[raw] ?? raw, lecturer = (r["PENSYARAH"] ?? "").trim().toUpperCase();
      if (cls && subject && lecturer) out.teaching.push({ term: sem, class: cls, subject, lecturer });
    }
  } else out.warnings.push("Sheet (REF 4) not found — no lecturer assignments.");

  const ref5 = find(book, "(REF 5)");
  if (ref5)
    for (const r of records(ref5)) {
      const sem = Number(r["SEM"]);
      if (sem !== 1 && sem !== 2) continue;
      out.benchmarks.push({
        term: sem, aliran_label: up(r["PROGRAM"]), subject: up(r["SUBJEK"]),
        ng_kmk: numOrNull(r["NILAI GRED KMK"]), ng_bmkpm: numOrNull(r["NILAI GRED BMKPM"]),
      });
    }

  return out;
}
