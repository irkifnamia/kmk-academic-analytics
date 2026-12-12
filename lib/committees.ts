import type { User } from "./session";

/**
 * XPRO certificates (sijil) and the official recipient list (senarai penerima), every unit:
 * Admin, Pengurusan and lecturers appointed to JK Sijil only. JK XPRO, Ketua Unit and Ketua Jabatan do not.
 */
export const canSijil = (u: User) => u.role === "admin" || u.role === "management" || !!u.committees?.includes("sijil");
