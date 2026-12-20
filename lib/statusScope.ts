import "server-only";
import type { User } from "./session";

export type StatusKind = "diag" | "tov" | "pspm";

/**
 * Which class × subject rows a user sees on a status view (Status markah Diagnostik, Status TOV, Status gred PSPM).
 * SQL condition on a teaching alias `tc` (session, term, class, subject) and a subject alias `sub` (unit), with exactly
 * one parameter at the given placeholder (e.g. "$6"), so parameter numbering stays fixed.
 * Lecturer: own classes · Ketua Unit: own unit · Ketua Jabatan: units of the jabatan · others: all.
 * JK Kecemerlangan sees every class and subject on Status markah Diagnostik, whatever their role, because they check
 * that every class has its diagnostic marks in (decided 20/12/2026).
 */
export function statusScope(u: User, kind: StatusKind, p: string): { sql: string; params: unknown[] } {
  if (kind === "diag" && u.committees?.includes("kecemerlangan")) return { sql: `${p}::text is not null`, params: [""] };
  if (u.role === "ketua_unit") return { sql: `sub.unit = ${p}`, params: [u.unit ?? ""] };
  if (u.role === "ketua_jabatan") return { sql: `sub.unit in (select code from unit where jabatan = ${p})`, params: [u.jabatan ?? ""] };
  if (u.role === "lecturer")
    return { sql: `exists (select 1 from teaching t2 where t2.session = tc.session and t2.term = tc.term and t2.class = tc.class and t2.subject = tc.subject and t2.staff_id = ${p})`, params: [u.id] };
  return { sql: `${p}::text is not null`, params: [""] };
}
