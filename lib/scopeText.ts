import type { Role } from "./session";

/** Plain-language reason for what a role can see, used in "why is this empty" notes. */
export const STAFF_SCOPE_TEXT: Record<Role, string> = {
  admin: "Admin boleh melihat semua pensyarah.",
  management: "Pengurusan boleh melihat semua pensyarah.",
  ketua_jabatan: "Ketua Jabatan hanya boleh melihat pensyarah dalam jabatannya.",
  ketua_unit: "Ketua Unit hanya boleh melihat pensyarah dalam unitnya.",
  lecturer: "Pensyarah hanya boleh melihat profil sendiri.",
  akses_pelajar: "Akses Pelajar tidak melihat data pensyarah.",
};
export const STUDENT_SCOPE_TEXT = "Pensyarah boleh melihat pelajar dalam kelas yang diajar, dan pelajar yang mengambil subjek yang diajar. Ketua Unit, Ketua Jabatan, JK Kecemerlangan, Akses Pelajar, Admin dan Pengurusan boleh melihat semua pelajar.";
