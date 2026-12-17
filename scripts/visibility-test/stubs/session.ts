export type Role = "admin" | "management" | "ketua_jabatan" | "ketua_unit" | "lecturer" | "akses_pelajar";
export type User = { id: number; code: string; name: string; role: Role; unit: string | null; jabatan: string | null; password_is_initial: boolean; committees: string[] };
export function staffScope(u: User, alias = "st", firstParam = 1): { sql: string; params: unknown[] } {
  switch (u.role) {
    case "admin": case "management": return { sql: "true", params: [] };
    case "ketua_jabatan": return { sql: `${alias}.unit in (select code from unit where jabatan = $${firstParam})`, params: [u.jabatan] };
    case "ketua_unit": return { sql: `${alias}.unit = $${firstParam}`, params: [u.unit] };
    case "akses_pelajar": return { sql: `$${firstParam}::int is null`, params: [0] };
    default: return { sql: `${alias}.id = $${firstParam}`, params: [u.id] };
  }
}
