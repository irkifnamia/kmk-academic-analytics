import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, readUserCookie, pwVersionOf } from "./auth";
import { q } from "./db";

export type Role = "admin" | "management" | "ketua_jabatan" | "ketua_unit" | "lecturer";
export type User = {
  id: number; code: string; name: string; role: Role; unit: string | null;
  jabatan: string | null; password_is_initial: boolean;
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin", management: "Pengurusan", ketua_jabatan: "Ketua Jabatan",
  ketua_unit: "Ketua Unit", lecturer: "Pensyarah",
};

export const currentUser = cache(async function currentUser(): Promise<User | null> {
  const c = await readUserCookie((await cookies()).get(USER_COOKIE)?.value);
  if (!c) return null;
  const rows = await q<User & { password_hash: string | null }>(
    `select s.id, s.code, s.name, s.role, s.unit, u.jabatan, s.password_is_initial, s.password_hash
     from staff s left join unit u on u.code = s.unit where s.id = $1 and s.active`, [c.id]);
  const u = rows[0];
  if (!u || (await pwVersionOf(u.password_hash)) !== c.pwVersion) return null;
  const { password_hash: _ignored, ...user } = u;
  return user;
});

export async function requireUser(roles?: Role[]): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (roles && !roles.includes(u.role)) redirect("/");
  return u;
}

/**
 * Which lecturers this user may see by name.
 * admin/management: all · ketua_jabatan: units in own jabatan · ketua_unit: own unit · lecturer: self only.
 * Returns a SQL condition on a staff alias plus its parameters.
 */
export function staffScope(u: User, alias = "st", firstParam = 1): { sql: string; params: unknown[] } {
  switch (u.role) {
    case "admin":
    case "management":
      return { sql: "true", params: [] };
    case "ketua_jabatan":
      return { sql: `${alias}.unit in (select code from unit where jabatan = $${firstParam})`, params: [u.jabatan] };
    case "ketua_unit":
      return { sql: `${alias}.unit = $${firstParam}`, params: [u.unit] };
    default:
      return { sql: `${alias}.id = $${firstParam}`, params: [u.id] };
  }
}

export const currentSession = cache(async function currentSession(): Promise<string | null> {
  const r = await q<{ code: string }>(
    `select code from academic_session order by is_current desc, code desc limit 1`);
  return r[0]?.code ?? null;
});
