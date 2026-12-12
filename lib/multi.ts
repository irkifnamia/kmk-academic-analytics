/**
 * Multiple-choice filters. A filter's choices travel in one URL parameter, joined by commas ("sis=SDS,SES").
 * Empty means no filter (everyone). Filter values never contain commas (codes, grades, class names, combinations).
 * In SQL the parameter stays a text: ($n = '' or col = any(string_to_array($n, ','))) — see anyOf().
 */
export function picks(v?: string | string[] | null): string[] {
  const s = Array.isArray(v) ? v.join(",") : v ?? "";
  return [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))];
}
/** Keep only allowed choices, in the allowed order, joined for the URL and SQL. */
export function pick(v: string | string[] | undefined | null, allowed: readonly string[]): string {
  const p = picks(v);
  return allowed.filter((a) => p.includes(a)).join(",");
}
/** Keep choices that pass a test (for open lists such as class names), in the order given. */
export const pickIf = (v: string | string[] | undefined | null, ok: (x: string) => boolean) => picks(v).filter(ok).join(",");
/** SQL: true when the text parameter is empty or col is one of its choices. */
export const anyOf = (col: string, param: string) => `(${param} = '' or ${col} = any(string_to_array(${param}, ',')))`;
/** Readable list of the chosen values for headings and file titles. */
export const named = (v: string, label: (x: string) => string = (x) => x) => picks(v).map(label).join(", ");
/** True when exactly one value is chosen (some views need one subject or one class). */
export const single = (v: string) => (picks(v).length === 1 ? picks(v)[0] : "");
