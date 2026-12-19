/** "Tap for details": link to the student name list filtered to what was tapped. Safe in server and client code. */
export type ListFilter = {
  session?: string; t?: number | string;
  /** programme label (SDS-1|2 …), aliran code (M001 …), class, subject, lecturer code */
  p?: string; aliran?: string; class?: string; sub?: string; staff?: string;
  /** subject mode: TOV grade(s), PSPM grade(s) (comma-joined), achievement band, Sasaran status.
   *  Any of these without a subject lists every subject. */
  tov?: string; grade?: string; band?: string; etr?: "capai" | "belum";
  /** jurusan (comma-joined) and unit (comma-joined), as the TOV / PSPM page filters */
  jur?: string; unit?: string;
  /** src=tov: every student × subject of the semester from the roster (as the TOV page), PSPM or not; notov=1: no TOV yet */
  src?: "tov"; notov?: 1 | string;
  /** general mode only: PNGS bin index (see PNGS_BINS) or "below" a risk threshold */
  bin?: number | string; below?: number | string;
  /** general mode only: PNGS range, both ends included (pmin ≤ PNGS ≤ pmax); either end may be left out */
  pmin?: number | string; pmax?: number | string;
};

export function listHref(f: ListFilter) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return `/students/list?${p}`;
}
