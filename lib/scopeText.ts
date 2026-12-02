import type { Role } from "./session";

/** Plain-language reason for what a role can see, used in "why is this empty" notes. */
export const STAFF_SCOPE_TEXT: Record<Role, string> = {
  admin: "Admin boleh melihat semua pensyarah.",
  management: "Pengurusan boleh melihat semua pensyarah.",
  ketua_jabatan: "Ketua Jabatan hanya boleh melihat profil pensyarah dalam unit di bawah jabatannya.",
  ketua_unit: "Ketua Unit hanya boleh melihat profil pensyarah dalam unitnya.",
  lecturer: "Pensyarah hanya boleh melihat profil sendiri. Pensyarah lain dipaparkan tanpa nama dalam analisis.",
};
export const STUDENT_SCOPE_TEXT =
  "Pensyarah hanya boleh melihat nama dan keputusan pelajar dalam kelas yang diajar pada sesi ini. Statistik keseluruhan kolej (tanpa nama) tetap boleh dilihat di Ringkasan, Peperiksaan dan Pelajar.";
