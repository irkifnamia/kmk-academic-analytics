import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, VIEW_COOKIE, readUserCookie, readViewAs, pwVersionOf } from "./auth";
import { q } from "./db";
import { SESSION_ORDER, NOT_DEMO, isDemo } from "./sessionName";

/** akses_pelajar: student results and profiles only (e.g. HEP, Peperiksaan), never lecturer data. */
export type Role = "admin" | "management" | "ketua_jabatan" | "ketua_unit" | "lecturer" | "akses_pelajar";
export type User = {
  id: number; code: string; name: string; role: Role; unit: string | null;
  jabatan: string | null; password_is_initial: boolean;
  /** Post of a Pengurusan account: "Pengarah" or "Timbalan Pengarah". */
  jawatan?: string | null;
  /** Committees this person sits on, e.g. "xpro", "kecemerlangan". */
  committees: string[];
  /** Set when an admin is previewing the site as this user. */
  viewedBy?: { id: number; code: string };
  /** Set when a Ketua Jabatan / Ketua Unit is viewing the site in a narrower role (e.g. as a lecturer of their own classes). */
  homeRole?: Role;
};

export const MODE_COOKIE = "kas_mode";

/** Roles a person may switch between: their own role and the narrower ones they also hold. */
export function modesFor(role: Role): Role[] {
  if (role === "ketua_jabatan") return ["ketua_jabatan", "ketua_unit", "lecturer"];
  if (role === "ketua_unit") return ["ketua_unit", "lecturer"];
  return [];
}

function applyMode(u: User, mode: string | undefined): User {
  const m = mode as Role | undefined;
  if (!m || m === u.role || !modesFor(u.role).includes(m)) return u;
  if (m === "ketua_unit" && !u.unit) return u;
  return { ...u, role: m, homeRole: u.role };
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin", management: "Pengurusan", ketua_jabatan: "Ketua Jabatan",
  ketua_unit: "Ketua Unit", lecturer: "Pensyarah", akses_pelajar: "Akses Pelajar",
};
/** The label shown for a person: their post (Pengarah, Timbalan Pengarah) if they hold one, else their role. */
export const roleLabelOf = (u: { role: Role; jawatan?: string | null }) => (u.role === "management" && u.jawatan) || ROLE_LABEL[u.role];
/** May see lecturers at all (lists, profiles, rankings, awards). Akses Pelajar may not. */
export const seesStaff = (u: { role: Role }) => u.role !== "akses_pelajar";

/** The person actually signed in (ignores "view as"). Use for password changes and data uploads. */
export const realUser = cache(async function realUser(): Promise<User | null> {
  const c = await readUserCookie((await cookies()).get(USER_COOKIE)?.value);
  if (!c) return null;
  const rows = await q<User & { password_hash: string | null }>(
    `select s.id, s.code, s.name, s.role, s.unit, u.jabatan, s.password_is_initial, s.committees, s.jawatan, s.password_hash
     from staff s left join unit u on u.code = s.unit where s.id = $1 and s.active`, [c.id]);
  const u = rows[0];
  if (!u || (await pwVersionOf(u.password_hash)) !== c.pwVersion) return null;
  const { password_hash: _ignored, ...user } = u;
  return user;
});

/** The user whose view the pages render: the signed-in user, or the person an admin is previewing. */
export const currentUser = cache(async function currentUser(): Promise<User | null> {
  const base = await baseUser();
  return base && applyMode(base, (await cookies()).get(MODE_COOKIE)?.value);
});

const baseUser = cache(async function baseUser(): Promise<User | null> {
  const real = await realUser();
  if (!real || real.role !== "admin") return real;
  const target = await readViewAs((await cookies()).get(VIEW_COOKIE)?.value, real.id);
  if (!target || target === real.id) return real;
  const [t] = await q<User>(
    `select s.id, s.code, s.name, s.role, s.unit, u.jabatan, false as password_is_initial, s.committees, s.jawatan
     from staff s left join unit u on u.code = s.unit where s.id = $1 and s.active`, [target]);
  return t ? { ...t, viewedBy: { id: real.id, code: real.code } } : real;
});

/** Who an upload is done as: the signed-in person in their chosen role (an admin's "view as" preview never uploads as someone else). */
export async function uploadUser(): Promise<User | null> {
  const [real, cur] = await Promise.all([realUser(), currentUser()]);
  return cur?.viewedBy ? real : cur;
}

export const COMMITTEES = {
  xpro: "JK XPRO (unit)", xpro_ketua: "Ketua JK XPRO",
  kecemerlangan: "JK Kecemerlangan",
  sijil: "JK Sijil",
} as const;
export { canSijil } from "./committees";
export type Committee = keyof typeof COMMITTEES;
/** The two committee pages. XPRO: unit members plus a leader. Kecemerlangan: one committee, every member sees everything. */
export type Board = "xpro" | "kecemerlangan";

/**
 * Who may open a committee page: admin, management, Ketua Jabatan, Ketua Unit,
 * the committee's leader, and members appointed for their unit.
 */
export function canBoard(u: User, b: Board) {
  if (["admin", "management", "ketua_jabatan", "ketua_unit"].includes(u.role)) return true;
  if (b === "kecemerlangan") return !!u.committees?.includes("kecemerlangan");
  return !!u.committees?.includes("xpro_ketua") || (!!u.committees?.includes("xpro") && !!u.unit);
}
/**
 * Units whose subjects they see on that page. null = all (admin, management, committee leader).
 * Kecemerlangan: Ketua Jabatan and Ketua Unit see every unit too (they see every student's results).
 * XPRO: Ketua Jabatan sees units in their jabatan; Ketua Unit and unit members their own unit.
 */
export async function boardUnits(u: User, b: Board): Promise<string[] | null> {
  if (u.role === "admin" || u.role === "management") return null;
  if (b === "kecemerlangan" && (u.role === "ketua_jabatan" || u.role === "ketua_unit")) return null;
  if (b === "kecemerlangan" ? u.committees?.includes("kecemerlangan") : u.committees?.includes("xpro_ketua")) return null;
  if (u.role === "ketua_jabatan") return (await q<{ code: string }>(`select code from unit where jabatan = $1`, [u.jabatan])).map((r) => r.code);
  return u.unit ? [u.unit] : [];
}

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
    case "akses_pelajar":
      return { sql: `$${firstParam}::int is null`, params: [0] };   // no lecturers at all (one parameter, numbering stays fixed)
    default:
      return { sql: `${alias}.id = $${firstParam}`, params: [u.id] };
  }
}

/** Only admin (the signed-in admin, also while previewing someone else) sees the demo session. */
export const seesDemo = cache(async function seesDemo(): Promise<boolean> {
  return (await realUser())?.role === "admin";
});

/** The default session: the one marked current, else the newest real one. The demo session only for admin, and only as a last resort. */
export const currentSession = cache(async function currentSession(): Promise<string | null> {
  const demo = await seesDemo();
  const r = await q<{ code: string }>(
    `select code from academic_session ${demo ? "" : `where ${NOT_DEMO}`} order by is_current and ${NOT_DEMO} desc, ${SESSION_ORDER} limit 1`);
  return r[0]?.code ?? null;
});

/** The session a page shows: the one asked for in the link, unless it is the demo session and the user is not admin; else the default. */
export async function pageSession(asked?: string | null): Promise<string> {
  if (asked && isDemo(asked) && !(await seesDemo())) asked = null;
  return asked || (await currentSession()) || "";
}
