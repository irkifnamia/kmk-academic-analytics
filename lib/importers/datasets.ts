/**
 * Every uploadable dataset: template columns, parser (preview) and commit (save).
 * Re-uploading a dataset updates rows; nothing is duplicated.
 */
import type { PoolClient } from "pg";
import { teachingSnapshot, logTeachingChanges } from "../classLog";
import { q } from "../db";
import { findTable, norm, type Grid, type Rec } from "./excel";
import { parsePspm, genderOf, type PspmParse } from "./pspm";
import { hashPassword, normaliseIc } from "../password";

export type DatasetKey =
  | "pelajar" | "spm" | "pensyarah" | "mengajar" | "pspm1" | "pspm2" | "bmkpm" | "glam" | "rujukan";

export type Parsed = { summary: Record<string, unknown>; warnings: string[]; data: unknown };

export type Dataset = {
  key: DatasetKey;
  title: string;
  help: string;
  perSession: boolean;
  template: { sheet: string; columns: string[]; example: (string | number)[][]; notes: string[] } | null;
  parse: (book: Map<string, Grid>, session: string) => Promise<Parsed>;
  commit: (c: PoolClient, data: unknown, session: string) => Promise<Record<string, number | string>>;
};

const up = (s: string | null | undefined) => norm(s);
const chunked = async (c: PoolClient, sql: string, cols: unknown[][], extra: unknown[] = [], size = 4000) => {
  const n = cols[0]?.length ?? 0;
  for (let i = 0; i < n; i += size) await c.query(sql, [...cols.map((a) => a.slice(i, i + size)), ...extra]);
};
const col = <T, K extends keyof T>(rows: T[], k: K) => rows.map((r) => r[k]);
const knownSet = async (sql: string) => new Set((await q<{ code: string }>(sql)).map((r) => r.code));

// ───────── Aliran derivation (when the student file has no ALIRAN column) ─────────
const SDS_NEW: Record<string, string> = { H: "M001", F: "M002", K: "M014", J: "M010", A: "M003" };
const SES_NEW: Record<string, string> = { B: "M021", P: "M022", C: "M024" };
const SES_SEM3: Record<string, string> = { H: "M031", F: "M032", K: "M034" };
function deriveAliran(system: string, cls: string, matric: string, sessionStartYY: string): string | null {
  const p = cls[0];
  if (system.startsWith("SES") && system.includes("3")) return SES_SEM3[p] ?? null;
  if (system.startsWith("SES")) return SES_NEW[p] ?? null;
  // SDS list may also hold SES Semester III students (intake a year earlier) in H/F/K classes
  const intakeYY = matric.slice(2, 4);
  if (SES_SEM3[p] && intakeYY && intakeYY < sessionStartYY) return SES_SEM3[p];
  return SDS_NEW[p] ?? null;
}

// ───────── 1. PELAJAR ─────────
type StudentRow = { matric: string; name: string; gender: string | null; aliran: string; c1: string; c2: string };
const pelajar: Dataset = {
  key: "pelajar", perSession: true,
  title: "Pelajar",
  help: "Senarai pelajar sesi ini: matrik, nama, aliran dan kelas. Fail eksport KMK (NAME, MATRIC ID, SYSTEM, CLASS) juga diterima — aliran dikira automatik.",
  template: {
    sheet: "PELAJAR",
    columns: ["NO MATRIK", "NAMA", "NO KP", "ALIRAN", "KELAS (SEM I)", "KELAS (SEM II)"],
    example: [["MS2618100001", "CONTOH NAMA BIN ALI", "080101020001", "M001", "H1T1", "H1T1"]],
    notes: [
      "NO KP hanya untuk menentukan jantina; ia tidak disimpan. Boleh dikosongkan.",
      "ALIRAN: M001..M034. Jika kosong, sistem kira daripada SISTEM + huruf kelas.",
      "KELAS (SEM II) boleh dikosongkan jika sama dengan Sem I.",
    ],
  },
  async parse(book, session) {
    const t = findTable(book, {
      matric: ["NO MATRIK", "MATRIC ID", "NO. MATRIK", "MATRIK"],
      name: ["NAMA", "NAME"],
      ic: ["NO KP", "NO KP (DUMMY)", "IC", "NO. KP"],
      aliran: ["ALIRAN"],
      system: ["SISTEM", "SYSTEM"],
      c1: ["KELAS (SEM I)", "KELAS", "CLASS"],
      c2: ["KELAS (SEM II)"],
    }, ["matric", "name", "c1"], /PELAJAR/i);
    if (!t) return { summary: {}, warnings: ["Lajur NO MATRIK, NAMA dan KELAS tidak dijumpai."], data: [] };
    const known = await knownSet(`select code from aliran`);
    const yy = session.slice(2, 4);
    const out: StudentRow[] = [], warnings: string[] = [];
    let noAliran = 0;
    for (const r of t.rows) {
      const matric = up(r.matric), name = (r.name ?? "").trim().toUpperCase(), c1 = up(r.c1);
      if (!matric || !c1) continue;
      let al = up(r.aliran);
      if (!al) al = deriveAliran(up(r.system), c1, matric, yy) ?? "";
      if (!known.has(al)) { noAliran++; continue; }
      out.push({ matric, name, gender: genderOf(r.ic, name), aliran: al, c1, c2: up(r.c2) || c1 });
    }
    if (noAliran) warnings.push(`${noAliran} pelajar diabaikan kerana aliran tidak dapat ditentukan.`);
    const by: Record<string, number> = {};
    for (const s of out) by[s.aliran] = (by[s.aliran] ?? 0) + 1;
    return {
      summary: { Pelajar: out.length, Kelas: new Set(out.map((s) => s.c1)).size,
        "Ikut aliran": Object.entries(by).sort().map(([k, v]) => `${k}: ${v}`).join(" · ") },
      warnings, data: out,
    };
  },
  async commit(c, data, session) {
    const rows = data as StudentRow[];
    await chunked(c, `insert into student(matric, name, gender) select * from unnest($1::text[], $2::text[], $3::text[])
      on conflict (matric) do update set name = excluded.name, gender = coalesce(excluded.gender, student.gender)`,
      [col(rows, "matric"), col(rows, "name"), col(rows, "gender")]);
    const classes = [...new Set(rows.flatMap((r) => [r.c1, r.c2]))];
    await c.query(`insert into class(session, code) select $1, unnest($2::text[]) on conflict do nothing`, [session, classes]);
    for (const [term, k] of [[1, "c1"], [2, "c2"]] as const) {
      await chunked(c, `insert into enrolment(session, term, matric, aliran, class)
        select $4, ${term}, * from unnest($1::text[], $2::text[], $3::text[])
        on conflict (session, term, matric) do update set aliran = excluded.aliran, class = excluded.class`,
        [col(rows, "matric"), col(rows, "aliran"), col(rows, k)], [session]);
    }
    return { Pelajar: rows.length };
  },
};

// ───────── 2. SPM ─────────
type SpmRow = { matric: string; subject: string; grade: string };
const spm: Dataset = {
  key: "spm", perSession: false,
  title: "Keputusan SPM",
  help: "Gred SPM pelajar, untuk mengira TOV. Format panjang (satu baris setiap subjek) atau lebar (satu lajur setiap subjek).",
  template: {
    sheet: "SPM",
    columns: ["NO MATRIK", "SUBJEK SPM", "GRED SPM"],
    example: [["MS2618100001", "MATEMATIK TAMBAHAN", "A"], ["MS2618100001", "BIOLOGI", "A+"]],
    notes: ["Nama subjek SPM mesti sama dengan lajur SPM dalam Rujukan (cth. MATEMATIK TAMBAHAN).",
      "Format lebar juga diterima: NO MATRIK + satu lajur bagi setiap subjek SPM."],
  },
  async parse(book) {
    const grades = new Set((await q<{ spm_grade: string }>(`select spm_grade from spm_grade_map`)).map((r) => r.spm_grade));
    const students = await knownSet(`select matric as code from student`);
    const long = findTable(book, { matric: ["NO MATRIK", "MATRIC ID"], subject: ["SUBJEK SPM", "SUBJEK"], grade: ["GRED SPM", "GRED"] },
      ["matric", "subject", "grade"], /SPM/i);
    const rows: SpmRow[] = [];
    if (long) {
      for (const r of long.rows) rows.push({ matric: up(r.matric), subject: up(r.subject), grade: up(r.grade) });
    } else {
      const wide = findTable(book, { matric: ["NO MATRIK", "MATRIC ID"] }, ["matric"], /SPM/i);
      if (!wide) return { summary: {}, warnings: ["Lajur NO MATRIK tidak dijumpai."], data: [] };
      for (const r of wide.rows) for (const [k, v] of Object.entries(r)) {
        if (["matric", "NO MATRIK", "MATRIC ID", "NAMA", "NAME", "BIL"].includes(k) || !v) continue;
        rows.push({ matric: up(r.matric), subject: k, grade: up(v) });
      }
    }
    const ok = rows.filter((r) => r.matric && grades.has(r.grade) && students.has(r.matric));
    const warnings: string[] = [];
    const badGrade = rows.filter((r) => r.grade && !grades.has(r.grade)).length;
    const noStudent = new Set(rows.filter((r) => !students.has(r.matric)).map((r) => r.matric)).size;
    if (badGrade) warnings.push(`${badGrade} gred tidak dikenali diabaikan (gred sah: ${[...grades].join(", ")}).`);
    if (noStudent) warnings.push(`${noStudent} no. matrik belum ada dalam senarai pelajar — muat naik Pelajar dahulu.`);
    const mapped = new Set((await q<{ spm_subject: string }>(`select spm_subject from tov_map`)).map((r) => r.spm_subject));
    const unmapped = [...new Set(ok.map((r) => r.subject))].filter((s) => !mapped.has(s));
    return {
      summary: { "Gred SPM": ok.length, Pelajar: new Set(ok.map((r) => r.matric)).size,
        "Subjek untuk TOV": [...new Set(ok.map((r) => r.subject))].filter((s) => mapped.has(s)).join(", "),
        "Subjek lain (tidak digunakan)": unmapped.length },
      warnings, data: ok,
    };
  },
  async commit(c, data) {
    const rows = data as SpmRow[];
    await chunked(c, `insert into spm_result(matric, spm_subject, grade) select * from unnest($1::text[], $2::text[], $3::text[])
      on conflict (matric, spm_subject) do update set grade = excluded.grade`,
      [col(rows, "matric"), col(rows, "subject"), col(rows, "grade")]);
    return { "Gred SPM": rows.length };
  },
};

// ───────── 3. PENSYARAH ─────────
const ROLE: Record<string, string> = {
  ADMIN: "admin", PENGARAH: "management", "TIMBALAN PENGARAH": "management", TP: "management",
  PENGURUSAN: "management", "KETUA JABATAN": "ketua_jabatan", KJ: "ketua_jabatan",
  "KETUA UNIT": "ketua_unit", KU: "ketua_unit", PENSYARAH: "lecturer",
  "AKSES PELAJAR": "akses_pelajar", HEP: "akses_pelajar", PEPERIKSAAN: "akses_pelajar", KJPP: "akses_pelajar", KAUNSELING: "akses_pelajar",
};
// Pengurusan posts recorded with the account (sijil are signed by the Timbalan Pengarah)
const JAWATAN: Record<string, string> = { PENGARAH: "Pengarah", "TIMBALAN PENGARAH": "Timbalan Pengarah", TP: "Timbalan Pengarah" };
// First password when NO KP is left empty
const DEFAULT_PW = "1234";
const STOP = new Set(["BIN", "BINTI", "BT", "BTE", "A/L", "A/P", "DR.", "DR", "HAJI", "HJ", "HAJAH", "HJH", "TS.", "IR.", "PROF."]);
export function initials(name: string) {
  const words = name.replace(/\./g, ". ").split(/[\s@]+/).filter((w) => w && !STOP.has(w.toUpperCase()) && /^[A-Z]/i.test(w));
  let s = words.map((w) => w[0]).join("").slice(0, 3);
  const last = words.at(-1) ?? "X";
  while (s.length < 3) s += last[s.length] ?? "X";
  return s.toUpperCase();
}
type StaffRow = { code: string | null; name: string; unit: string | null; role: string; ic: string; jawatan: string | null };
const pensyarah: Dataset = {
  key: "pensyarah", perSession: false,
  title: "Pensyarah & pengurusan",
  help: "Akaun log masuk. Kata laluan pertama = NO KP. Akaun dipadankan ikut KOD LOG MASUK, kemudian nama. Muat naik semula tidak menukar kata laluan yang telah ditukar oleh pengguna; akaun yang masih menggunakan kata laluan pertama mendapat kata laluan baharu daripada NO KP dalam fail.",
  template: {
    sheet: "PENSYARAH",
    columns: ["KOD LOG MASUK", "NAMA", "UNIT", "PERANAN", "NO KP"],
    example: [["AFJ", "AIMAN FIKRI BIN JAMALUDIN", "MATEMATIK", "Admin", "830208010559"],
      ["", "NAMA PENGARAH", "", "Pengarah", "700101020001"]],
    notes: ["KOD LOG MASUK boleh dikosongkan: sistem jana 3 huruf awal nama (nombor ditambah jika sama).",
      "PERANAN: Admin, Pengarah, Timbalan Pengarah, Ketua Jabatan, Ketua Unit, Pensyarah, Akses Pelajar (data pelajar sahaja; cth. HEP, Peperiksaan, KJPP, Kaunseling).",
      "NO KP kosong: kata laluan pertama ialah 1234.",
      "UNIT wajib bagi Ketua Jabatan, Ketua Unit dan Pensyarah. Baris dengan unit tidak dikenali (cth. subjek W) diabaikan."],
  },
  async parse(book) {
    const t = findTable(book, {
      code: ["KOD LOG MASUK", "KOD", "KOD PENGGUNA"], name: ["NAMA", "NAMA PENSYARAH", "NAME"],
      unit: ["UNIT"], role: ["PERANAN", "ROLE", "JAWATAN"], ic: ["NO KP", "NO KP (DUMMY)", "IC"],
    }, ["name", "ic"], /PENSYARAH/i);
    if (!t) return { summary: {}, warnings: ["Lajur NAMA dan NO KP tidak dijumpai."], data: [] };
    const units = await knownSet(`select code from unit`);
    const rows: StaffRow[] = [], warnings: string[] = [], noIc: string[] = [];
    let skipped = 0;
    for (const r of t.rows) {
      const name = up(r.name);
      if (!name) continue;
      const role = ROLE[up(r.role)] ?? "lecturer";
      const unit = up(r.unit) || null;
      const ic = normaliseIc(r.ic ?? "");
      if (!["admin", "management", "akses_pelajar"].includes(role) && (!unit || !units.has(unit))) { skipped++; continue; }
      if (!ic) noIc.push(name);
      else if (ic.length < 6 && ic !== DEFAULT_PW) { warnings.push(`${name}: NO KP tidak sah, diabaikan.`); continue; }
      rows.push({ code: up(r.code) || null, name, unit: unit && units.has(unit) && role !== "akses_pelajar" ? unit : null, role,
        ic: ic || DEFAULT_PW, jawatan: role === "management" ? JAWATAN[up(r.role)] ?? null : null });
    }
    if (skipped) warnings.push(`${skipped} baris diabaikan (unit tiada dalam analisis, cth. subjek W / DE / HQ).`);
    if (noIc.length) warnings.push(`Tiada NO KP, kata laluan pertama ${DEFAULT_PW}: ${noIc.join(", ")}.`);
    const by: Record<string, number> = {};
    for (const s of rows) by[s.role] = (by[s.role] ?? 0) + 1;
    return { summary: { Akaun: rows.length, ...by }, warnings, data: rows };
  },
  async commit(c, data) {
    const rows = data as StaffRow[];
    type Ex = { id: number; name: string; code: string; password_hash: string | null; password_is_initial: boolean };
    const all = (await c.query<Ex>(`select id, name, code, password_hash, password_is_initial from staff`)).rows;
    const byName = new Map(all.map((r) => [r.name, r])), byCode = new Map(all.map((r) => [r.code, r]));
    const taken = new Set(all.map((r) => r.code));
    let created = 0, updated = 0, reset = 0;
    for (const r of rows) {
      // An existing account is found by its login code first (so a corrected spelling of the name updates it), then by name
      const ex = (r.code ? byCode.get(r.code) : undefined) ?? byName.get(r.name);
      let code = r.code ?? ex?.code ?? null;
      if (!code) {
        const base = initials(r.name);
        code = base;
        for (let n = 2; taken.has(code); n++) code = `${base}${n}`;
      }
      taken.add(code);
      if (ex) {
        // A password the person has changed is kept. One still on its first password (or none) is set from this NO KP.
        const fresh = !ex.password_hash || ex.password_is_initial;
        if (r.jawatan) await c.query(`update staff set jawatan = null where jawatan = $1 and id <> $2`, [r.jawatan, ex.id]);
        await c.query(`update staff set code = $2, name = $3, unit = $4, role = $5, jawatan = $7, active = true,
                         password_hash = coalesce($6, password_hash), password_is_initial = password_is_initial or $6 is not null
                       where id = $1`,
          [ex.id, code, r.name, r.unit, r.role, fresh ? await hashPassword(r.ic) : null, r.jawatan]);
        updated++; if (fresh) reset++;
      } else {
        if (r.jawatan) await c.query(`update staff set jawatan = null where jawatan = $1`, [r.jawatan]);
        await c.query(`insert into staff(code, name, unit, role, jawatan, password_hash) values ($1,$2,$3,$4,$5,$6)`,
          [code, r.name, r.unit, r.role, r.jawatan, await hashPassword(r.ic)]);
        created++;
      }
    }
    return { Baharu: created, Dikemas_kini: updated, "Kata laluan pertama ditetapkan semula": reset };
  },
};

// ───────── 4. MENGAJAR ─────────
type TeachRow = { term: number; cls: string; subject: string; staff_id: number };
const TEACHER_RE = /([A-Z]{2}[A-Z0-9]{2}):\s*(.+?)(?=,\s*[A-Z]{2}[A-Z0-9]{2}:|$)/g;
const mengajar: Dataset = {
  key: "mengajar", perSession: true,
  title: "Pensyarah × kelas",
  help: "Siapa mengajar subjek apa di kelas mana, ikut semester. Fail eksport KMK (Semester, Class, Teacher, Subject) juga diterima. Subjek W/DE/HQ diabaikan.",
  template: {
    sheet: "MENGAJAR",
    columns: ["SEM", "KELAS", "KOD SUBJEK", "KOD LOG MASUK", "NAMA PENSYARAH"],
    example: [[1, "H1T1", "SM", "AFJ", "AIMAN FIKRI BIN JAMALUDIN"]],
    notes: ["SEM: 1 (Sem I/III) atau 2 (Sem II/IV).", "Isi KOD LOG MASUK atau NAMA PENSYARAH (salah satu cukup).",
      "Satu baris bagi setiap pensyarah. Muat naik semula menggantikan senarai bagi semester dalam fail."],
  },
  async parse(book) {
    const t = findTable(book, {
      sem: ["SEM", "SEMESTER"], cls: ["KELAS", "CLASS"], subject: ["KOD SUBJEK", "SUBJECT", "SUBJEK"],
      code: ["KOD LOG MASUK"], name: ["NAMA PENSYARAH", "TEACHER", "PENSYARAH"],
    }, ["sem", "cls", "subject"], /MENGAJAR|SEM/i);
    if (!t) return { summary: {}, warnings: ["Lajur SEM, KELAS dan KOD SUBJEK tidak dijumpai."], data: [] };
    const staff = (await q<{ id: number; code: string; name: string }>(`select id, code, name from staff`));
    const byCode = new Map(staff.map((s) => [s.code, s.id])), byName = new Map(staff.map((s) => [s.name, s.id]));
    const counted = await knownSet(`select code from subject where counted`);
    const out: TeachRow[] = [], unknown = new Set<string>();
    let ignored = 0;
    for (const r of t.rows) {
      const sem = Number(r.sem), cls = up(r.cls), subject = up(r.subject).slice(0, 2);
      if (!counted.has(subject)) { ignored++; continue; }
      const term = sem === 1 || sem === 3 ? 1 : 2;
      const people: string[] = [];
      const raw = r.name ?? "";
      if (/[A-Z]{2}[A-Z0-9]{2}:/.test(raw)) for (const m of raw.matchAll(TEACHER_RE)) people.push(up(m[2]));
      else if (raw) people.push(up(raw));
      const idByCode = r.code ? byCode.get(up(r.code)) : undefined;
      const ids = idByCode ? [idByCode] : people.map((p) => byName.get(p)).filter((x): x is number => !!x);
      if (!ids.length) { unknown.add(up(r.code) || people.join(" / ") || "(kosong)"); continue; }
      for (const id of ids) out.push({ term, cls, subject, staff_id: id });
    }
    const warnings = unknown.size ? [`${unknown.size} pensyarah tidak dijumpai dalam senarai akaun: ${[...unknown].slice(0, 8).join("; ")}${unknown.size > 8 ? "…" : ""}. Muat naik Pensyarah dahulu.`] : [];
    return {
      summary: { Tugasan: out.length, Semester: [...new Set(out.map((r) => r.term))].join(", "),
        Kelas: new Set(out.map((r) => r.cls)).size, Pensyarah: new Set(out.map((r) => r.staff_id)).size,
        "Baris subjek W/DE/HQ diabaikan": ignored },
      warnings, data: out,
    };
  },
  async commit(c, data, session) {
    const rows = data as TeachRow[];
    const terms = [...new Set(rows.map((r) => r.term))];
    const exec = async (sql: string, params: unknown[]) => (await c.query(sql, params)).rows;
    const before = await teachingSnapshot(exec, session, terms);   // for the Kelas page's change record
    await c.query(`delete from teaching where session = $1 and term = any($2::int[])`, [session, terms]);
    await c.query(`insert into class(session, code) select distinct $1, unnest($2::text[]) on conflict do nothing`,
      [session, col(rows, "cls")]);
    await chunked(c, `insert into teaching(session, term, class, subject, staff_id)
      select $5, * from unnest($1::int[], $2::text[], $3::text[], $4::int[]) on conflict do nothing`,
      [col(rows, "term"), col(rows, "cls"), col(rows, "subject"), col(rows, "staff_id")], [session]);
    const changed = await logTeachingChanges(exec, session, terms, before, null);
    return { Tugasan: rows.length, ...(changed ? { "Pensyarah bertukar": changed } : {}) };
  },
};

// ───────── 5/6. PSPM ─────────
function pspmDataset(term: 1 | 2): Dataset {
  return {
    key: term === 1 ? "pspm1" : "pspm2", perSession: true,
    title: term === 1 ? "Keputusan PSPM Sem I & III" : "Keputusan PSPM Sem II & IV",
    help: "Fail keputusan BMKPM seperti yang diterima (satu helaian bagi setiap aliran). Subjek W, HQ dan DE tidak dikira.",
    template: null,
    async parse(book, session) {
      const p = parsePspm(book, await knownSet(`select code from aliran`));
      const warnings = [...p.warnings];
      if (p.session && p.session !== session) warnings.unshift(`Fail ini untuk sesi ${p.session}, bukan ${session}. Tukar sesi dahulu.`);
      if (p.sheets.some((s) => s.term !== term)) warnings.unshift(`Fail ini mengandungi semester lain — gunakan kotak yang betul.`);
      return {
        summary: { Sesi: p.session, Pelajar: p.students.length, Gred: p.results.length,
          Helaian: p.sheets.map((s) => `${s.aliran}:${s.students}`).join(" · ") },
        warnings, data: p,
      };
    },
    async commit(c, data, session) {
      const p = data as PspmParse;
      if (p.session !== session) throw new Error(`Sesi fail (${p.session}) tidak sama dengan sesi dipilih (${session}).`);
      if (p.sheets.some((s) => s.term !== term)) throw new Error("Semester fail tidak sepadan dengan kotak ini.");
      await chunked(c, `insert into student(matric, name, gender) select * from unnest($1::text[], $2::text[], $3::text[])
        on conflict (matric) do update set name = excluded.name, gender = coalesce(excluded.gender, student.gender)`,
        [col(p.students, "matric"), col(p.students, "name"), col(p.students, "gender")]);
      await c.query(`insert into class(session, code) select distinct $1, unnest($2::text[]) on conflict do nothing`,
        [session, col(p.enrolments, "class")]);
      await c.query(`insert into paper(code, subject, term, credit) select * from unnest($1::text[], $2::text[], $3::int[], $4::int[])
        on conflict (code) do update set credit = excluded.credit, term = excluded.term`,
        [col(p.papers, "code"), col(p.papers, "subject"), col(p.papers, "term"), col(p.papers, "credit")]);
      await chunked(c, `insert into enrolment(session, term, matric, aliran, class)
        select $5, * from unnest($1::int[], $2::text[], $3::text[], $4::text[])
        on conflict (session, term, matric) do update set aliran = excluded.aliran, class = excluded.class`,
        [col(p.enrolments, "term"), col(p.enrolments, "matric"), col(p.enrolments, "aliran"), col(p.enrolments, "class")], [session]);
      await chunked(c, `insert into result(session, exam, matric, subject, paper, grade)
        select $6, * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
        on conflict (session, exam, matric, subject) do update set paper = excluded.paper, grade = excluded.grade`,
        [col(p.results, "exam"), col(p.results, "matric"), col(p.results, "subject"), col(p.results, "paper"), col(p.results, "grade")], [session]);
      await chunked(c, `insert into student_term(session, term, matric, pngs, pngk, catatan1, catatan2)
        select $7, * from unnest($1::int[], $2::text[], $3::numeric[], $4::numeric[], $5::text[], $6::text[])
        on conflict (session, term, matric) do update set pngs = excluded.pngs, pngk = excluded.pngk,
          catatan1 = excluded.catatan1, catatan2 = excluded.catatan2`,
        [col(p.terms, "term"), col(p.terms, "matric"), col(p.terms, "pngs"), col(p.terms, "pngk"), col(p.terms, "c1"), col(p.terms, "c2")], [session]);
      return { Pelajar: p.students.length, Gred: p.results.length };
    },
  };
}

// ───────── 7. BMKPM ─────────
type BenchRow = { term: number; label: string; subject: string; ng: number };
const bmkpm: Dataset = {
  key: "bmkpm", perSession: true,
  title: "Min nasional BMKPM",
  help: "Min nilai gred nasional bagi setiap subjek, untuk perbandingan KMK vs BMKPM.",
  template: {
    sheet: "BMKPM",
    columns: ["SEM", "PROGRAM", "KOD SUBJEK", "NG BMKPM"],
    example: [[1, "SDS-1|2", "SM", 3.52], [1, "SES-3|4", "SB", 3.63]],
    notes: ["SEM: 1 atau 2. PROGRAM: SDS-1|2, SES-1|2 atau SES-3|4."],
  },
  async parse(book) {
    const t = findTable(book, { sem: ["SEM"], label: ["PROGRAM"], subject: ["KOD SUBJEK", "SUBJEK"], ng: ["NG BMKPM", "NILAI GRED BMKPM"] },
      ["sem", "label", "subject", "ng"], /BMKPM/i);
    if (!t) return { summary: {}, warnings: ["Lajur SEM, PROGRAM, KOD SUBJEK dan NG BMKPM tidak dijumpai."], data: [] };
    const subj = await knownSet(`select code from subject`);
    const rows: BenchRow[] = t.rows
      .map((r) => ({ term: Number(r.sem), label: up(r.label), subject: up(r.subject), ng: Number(r.ng) }))
      .filter((r) => (r.term === 1 || r.term === 2) && subj.has(r.subject) && Number.isFinite(r.ng));
    return { summary: { Baris: rows.length }, warnings: rows.length < t.rows.length ? [`${t.rows.length - rows.length} baris tidak sah diabaikan.`] : [], data: rows };
  },
  async commit(c, data, session) {
    const rows = data as BenchRow[];
    await chunked(c, `insert into benchmark(session, term, aliran_label, subject, ng_bmkpm)
      select $5, * from unnest($1::int[], $2::text[], $3::text[], $4::numeric[])
      on conflict (session, term, aliran_label, subject) do update set ng_bmkpm = excluded.ng_bmkpm`,
      [col(rows, "term"), col(rows, "label"), col(rows, "subject"), col(rows, "ng")], [session]);
    return { Baris: rows.length };
  },
};

// ───────── 8. PESERTA GLAM (Kecemerlangan page, GLAM tab) ─────────
type GlamRow = { term: number; subject: string; matric: string };
type GlamData = { rows: GlamRow[]; replace: { term: number; subject: string }[] };
/** Names compared without spaces, dots or quotes; "BT" counts as "BINTI". */
const nameKey = (s: string | null | undefined) => up(s).replace(/\bBT\b/g, "BINTI").replace(/\bBN\b/g, "BIN").replace(/[^A-Z]/g, "");
const glam: Dataset = {
  key: "glam", perSession: true,
  title: "Peserta GLAM",
  help: "Senarai pelajar yang menyertai program GLAM, satu baris bagi setiap pelajar dan subjek. Muat naik menggantikan senarai subjek dan semester yang ada dalam fail; subjek lain kekal.",
  template: {
    sheet: "GLAM",
    columns: ["SEM", "NO MATRIK", "KOD SUBJEK", "NAMA", "KELAS"],
    example: [[1, "MS2618100001", "DM015", "CONTOH NAMA BIN ALI", "B1T1"], [1, "", "AM015", "CONTOH NAMA BINTI ABU", "A1T1"]],
    notes: [
      "SEM: 1 atau 2 (kosong = 1). KOD SUBJEK: kod kertas (DM015) atau kod subjek (DM).",
      "NO MATRIK boleh dikosongkan jika NAMA diisi: pelajar dipadankan ikut nama (dan KELAS jika ada nama sama) dalam senarai pelajar semester itu.",
      "Fail boleh mengandungi beberapa subjek. Senarai lama bagi subjek dan semester dalam fail diganti; subjek lain tidak berubah.",
    ],
  },
  async parse(book, session) {
    const t = findTable(book, {
      sem: ["SEM", "SEMESTER"],
      matric: ["NO MATRIK", "NO. MATRIK", "MATRIC ID", "MATRIK", "NO MATRIKS"],
      subject: ["KOD SUBJEK", "SUBJEK", "KOD KURSUS", "KURSUS"],
      name: ["NAMA", "NAME"],
      kelas: ["KELAS", "KELAS (SEM I)", "CLASS"],
    }, ["subject"], /GLAM/i);
    if (!t) return { summary: {}, warnings: ["Lajur KOD SUBJEK tidak dijumpai."], data: { rows: [], replace: [] } };
    const subj = await knownSet(`select code from subject`);
    const people = await q<{ term: number; matric: string; name: string; class: string }>(
      `select e.term, e.matric, s.name, e.class from enrolment e join student s on s.matric = e.matric where e.session = $1`, [session]);
    const byMatric = new Map(people.map((p) => [`${p.term}|${p.matric}`, p]));
    const known = new Set((await q<{ code: string }>(`select matric code from student`)).map((r) => r.code));
    const byName = new Map<string, typeof people>();
    for (const p of people) { const k = `${p.term}|${nameKey(p.name)}`; byName.set(k, [...(byName.get(k) ?? []), p]); }
    const out = new Map<string, GlamRow>(), warnings: string[] = [];
    let badSubject = 0, noStudent = 0, sameName = 0, byNameN = 0, notEnrolled = 0;
    for (const r of t.rows) {
      const term = up(r.sem) === "2" || up(r.sem) === "II" ? 2 : 1;
      const subject = up(r.subject).replace(/[^A-Z0-9]/g, "").slice(0, 2);
      if (!subj.has(subject)) { if (up(r.subject) || up(r.matric) || up(r.name)) badSubject++; continue; }
      let matric = up(r.matric).replace(/\s+/g, "");
      if (!matric && r.name) {
        let hits = byName.get(`${term}|${nameKey(r.name)}`) ?? [];
        if (hits.length > 1 && r.kelas) hits = hits.filter((h) => up(h.class) === up(r.kelas));
        if (hits.length === 1) { matric = hits[0].matric; byNameN++; } else { if (hits.length > 1) sameName++; else noStudent++; continue; }
      }
      if (!matric) continue;
      if (!known.has(matric)) { noStudent++; continue; }
      if (!byMatric.has(`${term}|${matric}`)) notEnrolled++;
      out.set(`${term}|${subject}|${matric}`, { term, subject, matric });
    }
    const rows = [...out.values()];
    const replace = [...new Map(rows.map((r) => [`${r.term}|${r.subject}`, { term: r.term, subject: r.subject }])).values()];
    if (badSubject) warnings.push(`${badSubject} baris dengan kod subjek yang tidak dikenali diabaikan.`);
    if (noStudent) warnings.push(`${noStudent} baris tidak dijumpai dalam senarai pelajar (no. matrik atau nama) dan diabaikan.`);
    if (sameName) warnings.push(`${sameName} baris tanpa no. matrik mempunyai nama yang sama dengan lebih daripada seorang pelajar; isi NO MATRIK atau KELAS.`);
    if (notEnrolled) warnings.push(`${notEnrolled} pelajar tiada dalam senarai pelajar semester itu (mungkin telah berhenti); disimpan tetapi tidak dikira.`);
    return {
      summary: { Penyertaan: rows.length, Pelajar: new Set(rows.map((r) => r.matric)).size, Subjek: replace.map((x) => `${x.subject} (Sem ${x.term})`).join(", "), "Dipadankan ikut nama": byNameN },
      warnings, data: { rows, replace },
    };
  },
  async commit(c, d, session) {
    const { rows, replace } = d as GlamData;
    for (const r of replace) await c.query(`delete from glam_participant where session = $1 and term = $2 and subject = $3`, [session, r.term, r.subject]);
    await chunked(c, `insert into glam_participant(session, term, subject, matric)
      select $4, * from unnest($1::int[], $2::text[], $3::text[]) on conflict do nothing`,
      [col(rows, "term"), col(rows, "subject"), col(rows, "matric")], [session]);
    return { Penyertaan: rows.length };
  },
};

// ───────── 9. RUJUKAN (subjects + TOV map, aliran) ─────────
type RefData = { subjects: { code: string; unit: string | null; jabatan: string | null; counted: boolean; spm: string | null }[];
  aliran: { code: string; jurusan: string; programme: string; stage: string }[] };
const rujukan: Dataset = {
  key: "rujukan", perSession: false,
  title: "Rujukan (subjek, unit, TOV, aliran)",
  help: "Jarang diubah. Gunakan jika ada subjek, unit atau aliran baharu, atau untuk menukar subjek SPM yang menjadi TOV.",
  template: {
    sheet: "SUBJEK",
    columns: ["KOD SUBJEK", "UNIT", "JABATAN", "DIANALISIS", "SUBJEK SPM (TOV)"],
    example: [["SM", "MATEMATIK", "MATEMATIK", "YA", "MATEMATIK TAMBAHAN"]],
    notes: ["Helaian kedua ALIRAN (pilihan): KOD ALIRAN, JURUSAN, SISTEM (SDS/SES), PERINGKAT (1|2 atau 3|4).",
      "Muat turun templat ini untuk melihat nilai semasa."],
  },
  async parse(book) {
    const s = findTable(book, { code: ["KOD SUBJEK"], unit: ["UNIT"], jabatan: ["JABATAN"], counted: ["DIANALISIS"], spm: ["SUBJEK SPM (TOV)", "SUBJEK SPM"] },
      ["code"], /SUBJEK/i);
    const a = findTable(book, { code: ["KOD ALIRAN"], jurusan: ["JURUSAN"], programme: ["SISTEM"], stage: ["PERINGKAT"] },
      ["code", "jurusan", "programme", "stage"], /ALIRAN/i);
    const data: RefData = {
      subjects: (s?.rows ?? []).filter((r) => up(r.code)).map((r) => ({
        code: up(r.code).slice(0, 2), unit: up(r.unit) || null, jabatan: up(r.jabatan) || null,
        counted: !["TIDAK", "NO", "N", "0"].includes(up(r.counted)), spm: up(r.spm) || null })),
      aliran: (a?.rows ?? []).filter((r) => up(r.code)).map((r) => ({
        code: up(r.code), jurusan: up(r.jurusan), programme: up(r.programme), stage: up(r.stage) })),
    };
    return { summary: { Subjek: data.subjects.length, Aliran: data.aliran.length }, warnings: [], data };
  },
  async commit(c, d) {
    const data = d as RefData;
    for (const s of data.subjects) {
      if (s.jabatan) await c.query(`insert into jabatan values ($1) on conflict do nothing`, [s.jabatan]);
      if (s.unit) await c.query(`insert into unit values ($1, $2) on conflict (code) do update set jabatan = coalesce($2, unit.jabatan)`,
        [s.unit, s.jabatan ?? "SAINS"]);
      await c.query(`insert into subject(code, unit, counted) values ($1,$2,$3)
        on conflict (code) do update set unit = excluded.unit, counted = excluded.counted`, [s.code, s.unit, s.counted]);
      if (s.spm) await c.query(`insert into tov_map values ($1,$2) on conflict (subject) do update set spm_subject = excluded.spm_subject`, [s.code, s.spm]);
    }
    for (const a of data.aliran) {
      await c.query(`insert into jurusan values ($1) on conflict do nothing`, [a.jurusan]);
      await c.query(`insert into aliran(code, jurusan, programme, stage) values ($1,$2,$3,$4)
        on conflict (code) do update set jurusan = excluded.jurusan, programme = excluded.programme, stage = excluded.stage`,
        [a.code, a.jurusan, a.programme, a.stage]);
    }
    return { Subjek: data.subjects.length, Aliran: data.aliran.length };
  },
};


export const DATASETS: Dataset[] = [pelajar, spm, pensyarah, mengajar, pspmDataset(1), pspmDataset(2), bmkpm, glam, rujukan];
export const datasetByKey = (k: string) => DATASETS.find((d) => d.key === k);

/** Current values of the reference tables, used to pre-fill the Rujukan template. */
export async function referenceRows() {
  const subjects = await q<{ code: string; unit: string | null; jabatan: string | null; counted: boolean; spm: string | null }>(
    `select s.code, s.unit, u.jabatan, s.counted, t.spm_subject as spm
     from subject s left join unit u on u.code = s.unit left join tov_map t on t.subject = s.code order by s.code`);
  const aliran = await q<{ code: string; jurusan: string; programme: string; stage: string }>(
    `select code, jurusan, programme, stage from aliran order by code`);
  return { subjects, aliran };
}
