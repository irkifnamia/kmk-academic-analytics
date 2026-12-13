import "server-only";
import type { User } from "./session";

/**
 * Visibility of individual student results (grades, marks), enforced in SQL wherever results are served.
 *   1. A lecturer sees the results of the subjects they teach (that session) for every student.
 *   2. A lecturer sees every subject only for their own students: students in a class they teach that session.
 * Admin, Pengurusan, Ketua Jabatan, Ketua Unit, Akses Pelajar and JK Kecemerlangan members: unrestricted (every student, every subject).
 * Lecturers themselves are scoped separately (staffScope in lib/session.ts: KU own unit, KJ own jabatan).
 * Each helper takes one SQL parameter: the viewer's staff id (null when unrestricted), so parameter numbering stays fixed.
 */
export const unrestricted = (u: User) =>
  u.role === "admin" || u.role === "management" || u.role === "ketua_jabatan" || u.role === "ketua_unit" || u.role === "akses_pelajar"
  || !!u.committees?.includes("kecemerlangan");

type Cols = { session: string; matric: string; subject: string };

/** The student is one of the viewer's own students in that session (viewer teaches their class in either semester). */
const ownStudent = (c: { session: string; matric: string }, p: string) =>
  `exists (select 1 from enrolment e9 join teaching t9 on t9.session = e9.session and t9.term = e9.term and t9.class = e9.class
           where e9.session = ${c.session} and e9.matric = ${c.matric} and t9.staff_id = ${p})`;
/** The viewer teaches this subject (any class) in that session. */
const ownSubject = (c: Cols, p: string) =>
  `exists (select 1 from teaching t8 where t8.session = ${c.session} and t8.subject = ${c.subject} and t8.staff_id = ${p})`;

/**
 * May this user see this student's result in this subject? SQL condition on the given columns, one parameter at $firstParam.
 * Default columns are those of a v_result / v_roster / v_diag alias `v`.
 */
export function resultScope(u: User, firstParam: number, c: Cols = { session: "v.session", matric: "v.matric", subject: "v.subject" }): { sql: string; params: unknown[] } {
  const p = `$${firstParam}::int`;
  if (unrestricted(u)) return { sql: `${p} is null`, params: [null] };
  return { sql: `(${ownSubject(c, p)} or ${ownStudent(c, p)})`, params: [u.id] };
}

/**
 * Which students' names and profiles this user may open: students with at least one result they may see,
 * plus their own students. SQL condition on an enrolment alias `e`, one parameter at $firstParam.
 */
export function studentScope(u: User, firstParam: number): { sql: string; params: unknown[] } {
  const p = `$${firstParam}::int`;
  if (unrestricted(u)) return { sql: `${p} is null`, params: [null] };
  const r: Cols = { session: "r9.session", matric: "r9.matric", subject: "r9.subject" };
  const subj = ownSubject(r, p);
  return {
    sql: `(${ownStudent({ session: "e.session", matric: "e.matric" }, p)}
           or exists (select 1 from v_roster r9 where r9.session = e.session and r9.matric = e.matric and (${subj})))`,
    params: [u.id],
  };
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
