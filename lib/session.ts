import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, readUserId } from "./auth";
import { q } from "./db";

export type Role = "admin" | "management" | "unit_head" | "lecturer";
export type User = { id: number; name: string; role: Role; unit: string | null; lecturer_id: number | null };

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin", management: "Pengurusan", unit_head: "Ketua Unit", lecturer: "Pensyarah",
};

export async function currentUser(): Promise<User | null> {
  const id = await readUserId((await cookies()).get(USER_COOKIE)?.value);
  if (id === null) return null;
  const rows = await q<User>(
    `select id, name, role, unit, lecturer_id from app_user where id = $1 and active`, [id]);
  return rows[0] ?? null;
}

export async function requireUser(roles?: Role[]): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (roles && !roles.includes(u.role)) redirect("/");
  return u;
}
