import "server-only";

/**
 * Record of lecturer changes for the Kelas page.
 * A Mengajar upload (or "salin Sem 1 → Sem 2") replaces a semester's whole teaching list, so a change is found by
 * comparing the list before and after: for each class × subject whose lecturer(s) differ, one class_log row.
 * A semester with no teaching list before (its first upload) is not compared.
 * Student class changes are logged by a trigger on enrolment (db/migrations/2026-12-15-class-log.sql).
 */
type Exec = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
type Snap = { term: number; class: string; subject: string; staff: string };

const SNAP = `select t.term, t.class, t.subject, string_agg(s.code, ', ' order by s.code) staff
  from teaching t join staff s on s.id = t.staff_id
  where t.session = $1 and t.term = any($2::int[]) group by 1, 2, 3`;

export async function teachingSnapshot(exec: Exec, session: string, terms: number[]): Promise<Snap[]> {
  return (await exec(SNAP, [session, terms])) as Snap[];
}

/** Compare with the snapshot taken before the change and log what moved. Returns how many class × subject changed. */
export async function logTeachingChanges(exec: Exec, session: string, terms: number[], before: Snap[], source: string | null) {
  const after = await teachingSnapshot(exec, session, terms);
  const had = new Set(before.map((r) => Number(r.term)));
  const key = (r: Snap) => `${r.term}|${r.class}|${r.subject}`;
  const b = new Map(before.map((r) => [key(r), r])), a = new Map(after.map((r) => [key(r), r]));
  const t: number[] = [], c: string[] = [], s: string[] = [], o: (string | null)[] = [], n: (string | null)[] = [];
  for (const k of new Set([...b.keys(), ...a.keys()])) {
    const was = b.get(k), now = a.get(k), r = (was ?? now)!;
    if (!had.has(Number(r.term)) || (was?.staff ?? null) === (now?.staff ?? null)) continue;
    t.push(Number(r.term)); c.push(r.class); s.push(r.subject); o.push(was?.staff ?? null); n.push(now?.staff ?? null);
  }
  if (t.length) await exec(
    `insert into class_log (session, term, kind, class, subject, old_value, new_value, source)
     select $1, x.t, 'pensyarah', x.c, x.s, x.o, x.n, coalesce($7, nullif(current_setting('kas.source', true), ''))
     from unnest($2::int[], $3::text[], $4::text[], $5::text[], $6::text[]) as x(t, c, s, o, n)`,
    [session, t, c, s, o, n, source]);
  return t.length;
}
