import "server-only";
import type { User } from "./session";

/**
 * Which students' names this user may see.
 * Lecturers: students in classes they teach this session. Everyone else: all students.
 * Returns a SQL condition on an enrolment alias `e` (session in $1) plus extra params.
 */
export function studentScope(u: User, firstParam: number): { sql: string; params: unknown[] } {
  if (u.role === "lecturer") {
    return {
      sql: `exists (select 1 from teaching t where t.session = e.session and t.class = e.class and t.staff_id = $${firstParam})`,
      params: [u.id],
    };
  }
  // Keep the parameter slot so later parameter numbers stay fixed
  return { sql: `$${firstParam}::int is null`, params: [null] };
}

export const PNGS_BINS = [
  { label: "< 2.00", lo: -1, hi: 2 },
  { label: "2.00–2.49", lo: 2, hi: 2.5 },
  { label: "2.50–2.99", lo: 2.5, hi: 3 },
  { label: "3.00–3.24", lo: 3, hi: 3.25 },
  { label: "3.25–3.49", lo: 3.25, hi: 3.5 },
  { label: "3.50–3.74", lo: 3.5, hi: 3.75 },
  { label: "3.75–3.99", lo: 3.75, hi: 4 },
  { label: "4.00", lo: 4, hi: 9 },
];
