import "server-only";
import { cache } from "react";
import { qc as q } from "./db";
import { SESSION_ORDER } from "./sessionName";

/** Sessions list and which exams exist for a session, fetched together and cached per request. */
export const sessionMeta = cache(async (session: string) => {
  const [sessions, flags] = await Promise.all([
    q<{ code: string }>(`select code from academic_session order by ${SESSION_ORDER}`),
    q<{ t2: boolean; st2: boolean; tt2: boolean }>(
      `select exists (select 1 from result where session = $1 and exam = 'PSPM2') t2,
              exists (select 1 from student_term where session = $1 and term = 2) st2,
              exists (select 1 from teaching where session = $1 and term = 2) tt2`, [session]),
  ]);
  // teachT2: the Sem II / IV class list is in, so planning slips (TOV + target) work before PSPM II / IV is out
  return { sessions: sessions.map((r) => r.code), hasT2: flags[0].t2, hasStudentT2: flags[0].st2, teachT2: flags[0].tt2 };
});
