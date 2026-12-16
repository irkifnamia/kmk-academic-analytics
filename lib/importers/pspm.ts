import type { Grid } from "./excel";

export const GRADE_NG: Record<string, number> = {
  A: 4, "A-": 3.67, "B+": 3.33, B: 3, "B-": 2.67, "C+": 2.33, C: 2,
  "C-": 1.67, "D+": 1.33, D: 1, F: 0,
};

/** Subjects that never count toward PNGS. W* papers and HQ (not part of PNGS, not analysed) are skipped entirely. */
export const NOT_COUNTED = new Set(["DE"]);
const SKIP = (paper: string) => paper.startsWith("W") || paper.startsWith("HQ");

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };

export type PspmParse = {
  kind: "pspm";
  session: string;
  sheets: { sheet: string; aliran: string; semester: number; term: number; students: number }[];
  students: { matric: string; name: string; aliran: string; gender: string | null }[];
  enrolments: { term: number; matric: string; aliran: string; class: string }[];
  papers: { code: string; subject: string; term: number; credit: number }[];
  results: { exam: "PSPM1" | "PSPM2"; matric: string; subject: string; paper: string; grade: string }[];
  terms: { term: number; matric: string; pngs: number | null; pngk: number | null; c1: string | null; c2: string | null }[];
  warnings: string[];
};

/** Gender from IC last digit (odd = L), else from BIN/BINTI in the name. The IC is not kept. */
export function genderOf(ic: string | null | undefined, name: string): string | null {
  const d = (ic ?? "").replace(/\D/g, "");
  if (d.length === 12) return Number(d[11]) % 2 === 1 ? "L" : "P";
  const n = ` ${name.toUpperCase()} `;
  if (/ (BINTI|BT|A\/P) /.test(n)) return "P";
  if (/ (BIN|A\/L) /.test(n)) return "L";
  return null;
}

const PAPER_RE = /^[A-Z]{2}\d{3}$/;

function num(v: string | null): number | null {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse an official BMKPM "SENARAI KEPUTUSAN PEPERIKSAAN" workbook.
 * Each sheet = one aliran; row 4 holds "SEMESTER x SESI yyyy/yyyy", row 6 "Aliran : Mxxx (...)",
 * row 8 is the header.
 */
export function parsePspm(book: Map<string, Grid>, knownAliran: Set<string>): PspmParse {
  const out: PspmParse = {
    kind: "pspm", session: "", sheets: [], students: [], enrolments: [],
    papers: [], results: [], terms: [], warnings: [],
  };
  const papers = new Map<string, PspmParse["papers"][number]>();
  const seenStudent = new Map<string, PspmParse["students"][number]>();
  let pngsMismatch = 0;

  for (const [sheet, grid] of book) {
    const top = grid.slice(0, 10).map((r) => (r ?? []).filter(Boolean).join(" "));
    // Header lines: "SEMESTER I SESI 2026/2027" (or "SEMESTER 1 ..."), and "Aliran : M001 (...)" (or "Kolej: 18 | Jurusan: M001 (...)")
    const semLine = top.find((t) => /SEMESTER\s+([IV]+|\d)\s+SESI/i.test(t));
    const aliLine = top.find((t) => /(Aliran|Jurusan)\s*:\s*M\d{3}/i.test(t));
    if (!semLine || !aliLine) {
      out.warnings.push(`Sheet "${sheet}" skipped: no SEMESTER / Aliran header found.`);
      continue;
    }
    const sm = semLine.match(/SEMESTER\s+([IV]+|\d)\s+SESI\s+(\d{4}\/\d{4})/i)!;
    const semester = /^\d$/.test(sm[1]) ? Number(sm[1]) : ROMAN[sm[1].toUpperCase()];
    const session = sm[2];
    if (out.session && out.session !== session)
      out.warnings.push(`Sheet "${sheet}" is session ${session}, others are ${out.session}.`);
    out.session ||= session;
    const term = semester % 2 === 1 ? 1 : 2;
    const exam = term === 1 ? "PSPM1" : "PSPM2";
    const aliran = aliLine.match(/(?:Aliran|Jurusan)\s*:\s*(M\d{3})/i)?.[1]?.toUpperCase() ?? "";
    if (!knownAliran.has(aliran)) {
      out.warnings.push(`Sheet "${sheet}": unknown aliran "${aliran}" — skipped. Add it to the aliran table first.`);
      continue;
    }

    const hIdx = grid.findIndex((r) => (r ?? []).some((c) => c?.toUpperCase() === "NO MATRIK"));
    if (hIdx < 0) { out.warnings.push(`Sheet "${sheet}": header row not found.`); continue; }
    const header = grid[hIdx].map((h) => (h ?? "").trim().toUpperCase());
    const col = (name: string) => header.indexOf(name);
    const iM = col("NO MATRIK"), iN = col("NAMA"), iC1 = col("KELAS (SEM I)"), iC2 = col("KELAS (SEM II)");
    const iKP = col("NO KP");
    const iP1 = col("PNGS1"), iP2 = col("PNGS2"), iK = col("PNGK");
    const iR1 = col("CATATAN1"), iR2 = col("CATATAN2");
    const paperCols = header
      .map((h, i) => ({ h, i }))
      .filter(({ h }) => PAPER_RE.test(h) && !SKIP(h));
    for (const { h } of paperCols) {
      if (!papers.has(h))
        papers.set(h, { code: h, subject: h.slice(0, 2), term: Number(h[3]), credit: Number(h[4]) });
    }

    let n = 0;
    for (let r = hIdx + 1; r < grid.length; r++) {
      const row = grid[r] ?? [];
      const matric = row[iM]?.toUpperCase();
      if (!matric || !/^[A-Z]{2}\d+/.test(matric)) continue;
      n++;
      const name = row[iN] ?? "";
      seenStudent.set(matric, { matric, name, aliran, gender: genderOf(iKP >= 0 ? row[iKP] : null, name) });
      // A class cell can hold "#N/A" or "-" (e.g. no Sem II class for a student who left): no class then
      const cls = (v: string | null | undefined) => (v && /^[A-Z0-9]+$/i.test(v.trim()) ? v.trim().toUpperCase() : null);
      if (iC1 >= 0 && cls(row[iC1])) out.enrolments.push({ term: 1, matric, aliran, class: cls(row[iC1])! });
      if (iC2 >= 0 && cls(row[iC2])) out.enrolments.push({ term: 2, matric, aliran, class: cls(row[iC2])! });

      let wsum = 0, csum = 0, complete = true;
      for (const { h, i } of paperCols) {
        const g = row[i]?.toUpperCase();
        if (!g) { complete = false; continue; }
        const subject = h.slice(0, 2);
        out.results.push({ exam, matric, subject, paper: h, grade: g });
        if (!NOT_COUNTED.has(subject)) {
          if (!(g in GRADE_NG)) { complete = false; continue; }
          wsum += GRADE_NG[g] * Number(h[4]);
          csum += Number(h[4]);
        }
      }
      const pngs = num(row[term === 1 ? iP1 : iP2] ?? null);
      if (complete && csum > 0 && pngs !== null && Math.abs(Math.round((wsum / csum) * 100) / 100 - pngs) > 0.011)
        pngsMismatch++;
      out.terms.push({
        term, matric, pngs, pngk: num(row[iK] ?? null),
        c1: iR1 >= 0 ? row[iR1] ?? null : null, c2: iR2 >= 0 ? row[iR2] ?? null : null,
      });
    }
    out.sheets.push({ sheet, aliran, semester, term, students: n });
  }

  out.students = [...seenStudent.values()];
  out.papers = [...papers.values()];
  if (pngsMismatch)
    out.warnings.push(`${pngsMismatch} students' PNGS differ from the recalculated value — check which subjects count.`);
  if (!out.sheets.length) out.warnings.push("No result sheets recognised in this file.");
  return out;
}
