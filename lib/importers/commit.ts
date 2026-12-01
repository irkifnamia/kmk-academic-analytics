import type { PoolClient } from "pg";
import { tx } from "../db";
import type { PspmParse } from "./pspm";
import type { MasterParse } from "./master";

/** Insert rows with one statement per chunk using unnest(array, array, ...). */
async function bulk(
  c: PoolClient,
  sql: string, // must use $1..$n as arrays in an unnest(...)
  cols: unknown[][],
  extra: unknown[] = [], // scalar params appended after the arrays
  chunk = 5000,
) {
  const n = cols[0]?.length ?? 0;
  for (let i = 0; i < n; i += chunk) {
    await c.query(sql, [...cols.map((col) => col.slice(i, i + chunk)), ...extra]);
  }
}

const pick = <T, K extends keyof T>(rows: T[], k: K) => rows.map((r) => r[k]);

export async function commitPspm(p: PspmParse, user: string) {
  return tx(async (c) => {
    const s = p.session;
    await c.query(`insert into academic_session(code) values ($1) on conflict do nothing`, [s]);

    await bulk(c,
      `insert into student(matric, name, aliran, session)
       select m, n, a, $4 from unnest($1::text[], $2::text[], $3::text[]) as t(m,n,a)
       on conflict (matric) do update set name = excluded.name, aliran = excluded.aliran, session = excluded.session`,
      [pick(p.students, "matric"), pick(p.students, "name"), pick(p.students, "aliran")],
      [s],
    );

    // classes: jurusan from the aliran of any student in it
    await c.query(
      `insert into class(session, code, jurusan)
       select distinct on (cl) $1, cl, al.jurusan
       from unnest($2::text[], $3::text[]) as t(cl, a) join aliran al on al.code = t.a
       on conflict (session, code) do nothing`,
      [s, pick(p.enrolments, "class"), pick(p.enrolments, "aliran")],
    );

    await c.query(
      `insert into paper(code, subject, term, credit)
       select * from unnest($1::text[], $2::text[], $3::int[], $4::int[])
       on conflict (code) do update set credit = excluded.credit, term = excluded.term`,
      [pick(p.papers, "code"), pick(p.papers, "subject"), pick(p.papers, "term"), pick(p.papers, "credit")],
    );

    await bulk(c,
      `insert into enrolment(session, term, matric, aliran, class)
       select $5, * from unnest($1::int[], $2::text[], $3::text[], $4::text[])
       on conflict (session, term, matric) do update set aliran = excluded.aliran, class = excluded.class`,
      [pick(p.enrolments, "term"), pick(p.enrolments, "matric"), pick(p.enrolments, "aliran"), pick(p.enrolments, "class")],
      [s],
    );

    await bulk(c,
      `insert into result(session, exam, matric, subject, paper, grade)
       select $6, * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
       on conflict (session, exam, matric, subject) do update set paper = excluded.paper, grade = excluded.grade`,
      [pick(p.results, "exam"), pick(p.results, "matric"), pick(p.results, "subject"), pick(p.results, "paper"), pick(p.results, "grade")],
      [s],
    );

    await bulk(c,
      `insert into student_term(session, term, matric, pngs, pngk, catatan1, catatan2)
       select $7, * from unnest($1::int[], $2::text[], $3::numeric[], $4::numeric[], $5::text[], $6::text[])
       on conflict (session, term, matric) do update set pngs = excluded.pngs, pngk = excluded.pngk,
         catatan1 = excluded.catatan1, catatan2 = excluded.catatan2`,
      [pick(p.terms, "term"), pick(p.terms, "matric"), pick(p.terms, "pngs"), pick(p.terms, "pngk"), pick(p.terms, "c1"), pick(p.terms, "c2")],
      [s],
    );

    const summary = {
      session: s, sheets: p.sheets, students: p.students.length,
      results: p.results.length, warnings: p.warnings,
    };
    await c.query(`insert into import_log(by_user, kind, summary) values ($1,'pspm_result',$2)`, [user, summary]);
    return summary;
  });
}

export async function commitMaster(m: MasterParse, session: string, user: string) {
  return tx(async (c) => {
    const warnings = [...m.warnings];
    await c.query(`insert into academic_session(code) values ($1) on conflict do nothing`, [session]);

    await bulk(c,
      `insert into student(matric, name, gender, bumi)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::text[])
       on conflict (matric) do update set gender = excluded.gender, bumi = excluded.bumi`,
      [pick(m.profiles, "matric"), pick(m.profiles, "name"), pick(m.profiles, "gender"), pick(m.profiles, "bumi")],
    );

    await c.query(
      `insert into class(session, code, jurusan)
       select $1, code, j from unnest($2::text[], $3::text[]) as t(code, j)
       where j in (select code from jurusan)
       on conflict (session, code) do update set jurusan = excluded.jurusan`,
      [session, pick(m.classes, "code"), pick(m.classes, "jurusan")],
    );

    // TOV: only for known students and subjects
    const tovRes = await c.query(
      `with t as (select * from unnest($1::text[], $2::text[], $3::text[]) as t(m, s, g))
       insert into result(session, exam, matric, subject, grade)
       select $4, 'TOV', t.m, t.s, t.g from t
       where exists (select 1 from student where matric = t.m)
         and exists (select 1 from subject where code = t.s)
       on conflict (session, exam, matric, subject) do update set grade = excluded.grade`,
      [pick(m.tov, "matric"), pick(m.tov, "subject"), pick(m.tov, "grade"), session],
    );
    const skipped = m.tov.length - (tovRes.rowCount ?? 0);
    if (skipped > 0) warnings.push(`${skipped} TOV rows skipped (unknown student or subject).`);

    // Lecturers; unit = the unit of the subject they teach most
    const lecUnit = new Map<string, Map<string, number>>();
    for (const t of m.teaching) {
      const mm = lecUnit.get(t.lecturer) ?? new Map();
      mm.set(t.subject, (mm.get(t.subject) ?? 0) + 1);
      lecUnit.set(t.lecturer, mm);
    }
    const names = [...lecUnit.keys()];
    const topSubj = names.map((n) => [...lecUnit.get(n)!.entries()].sort((a, b) => b[1] - a[1])[0][0]);
    await c.query(
      `insert into lecturer(name, unit)
       select n, s.unit from unnest($1::text[], $2::text[]) as t(n, subj) left join subject s on s.code = t.subj
       on conflict (name) do update set unit = coalesce(excluded.unit, lecturer.unit)`,
      [names, topSubj],
    );
    await c.query(
      `insert into app_user(name, role, unit, lecturer_id)
       select l.name, 'lecturer', l.unit, l.id from lecturer l where l.name = any($1)
       on conflict (name) do update set lecturer_id = excluded.lecturer_id,
         unit = coalesce(app_user.unit, excluded.unit)`,
      [names],
    );

    // Teaching: replace this session's assignments for the terms present in the file
    const terms = [...new Set(m.teaching.map((t) => t.term))];
    await c.query(`delete from teaching where session = $1 and term = any($2::int[])`, [session, terms]);
    const unknownSubj = new Set(m.teaching.filter((t) => !["DE"].includes(t.subject)).map((t) => t.subject));
    const known = (await c.query<{ code: string }>(`select code from subject`)).rows.map((r) => r.code);
    for (const k of known) unknownSubj.delete(k);
    if (unknownSubj.size) warnings.push(`Teaching rows for unknown subjects skipped: ${[...unknownSubj].join(", ")}.`);
    await c.query(
      `insert into teaching(session, term, class, subject, lecturer)
       select distinct $5, t.term, t.cls, t.subj, l.id
       from unnest($1::int[], $2::text[], $3::text[], $4::text[]) as t(term, cls, subj, lec)
       join lecturer l on l.name = t.lec
       join subject s on s.code = t.subj
       on conflict do nothing`,
      [pick(m.teaching, "term"), pick(m.teaching, "class"), pick(m.teaching, "subject"), pick(m.teaching, "lecturer"), session],
    );
    // Make sure every taught class exists
    await c.query(
      `insert into class(session, code) select distinct session, class from teaching where session = $1
       on conflict do nothing`, [session]);

    await c.query(
      `insert into benchmark(session, term, aliran_label, subject, ng_kmk, ng_bmkpm)
       select $6, * from unnest($1::int[], $2::text[], $3::text[], $4::numeric[], $5::numeric[]) as t(tm, al, sb, k, b)
       where sb in (select code from subject)
       on conflict (session, term, aliran_label, subject) do update set ng_kmk = excluded.ng_kmk, ng_bmkpm = excluded.ng_bmkpm`,
      [pick(m.benchmarks, "term"), pick(m.benchmarks, "aliran_label"), pick(m.benchmarks, "subject"),
       pick(m.benchmarks, "ng_kmk"), pick(m.benchmarks, "ng_bmkpm"), session],
    );

    const summary = {
      session, profiles: m.profiles.length, tov: tovRes.rowCount, lecturers: names.length,
      teaching: m.teaching.length, benchmarks: m.benchmarks.length, warnings,
    };
    await c.query(`insert into import_log(by_user, kind, summary) values ($1,'master_dataset',$2)`, [user, summary]);
    return summary;
  });
}
