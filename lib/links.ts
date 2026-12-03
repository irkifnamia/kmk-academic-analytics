/** "Tap for details": link to the student name list filtered to what was tapped. Safe in server and client code. */
export type ListFilter = {
  session?: string; t?: number | string;
  /** programme label (SDS-1|2 …), aliran code (M001 …), class, subject, lecturer code */
  p?: string; aliran?: string; class?: string; sub?: string; staff?: string;
  /** subject mode only: TOV grade, PSPM grade, achievement band, Sasaran status */
  tov?: string; grade?: string; band?: string; etr?: "capai" | "belum";
  /** general mode only: PNGS bin index (see PNGS_BINS) or "below" a risk threshold */
  bin?: number | string; below?: number | string;
};

export function listHref(f: ListFilter) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return `/students/list?${p}`;
}
