import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import { uploadUser } from "@/lib/session";
import { tx, dataChanged } from "@/lib/db";
import { readUpload } from "@/lib/importers/excel";
import { parseDiag, canUploadDiag } from "@/lib/diagnostic/upload";
import { REFRESH_SQL } from "@/lib/lecturers";
import { isDemo, isRealSession } from "@/lib/sessionName";

export const maxDuration = 60;

/**
 * Diagnostic upload: preview, then commit. Each (student, subject) in the file overwrites its existing mark.
 * test 1–3 = one test; test 0 = a combined file with a column per test (D1, D2, D3 / Ultimate Spark), all saved at once.
 */
export async function POST(req: NextRequest) {
  const user = await uploadUser();
  if (!user || !canUploadDiag(user)) return NextResponse.json({ error: "Tiada akses untuk memuat naik diagnostik." }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file");
  const session = String(form.get("session") ?? "");
  const term = Number(form.get("term")), test = Number(form.get("test"));
  const commit = String(form.get("mode")) === "commit";
  if (!(file instanceof File)) return NextResponse.json({ error: "Tiada fail." }, { status: 400 });
  if (isDemo(session)) return NextResponse.json({ error: "Sesi demo hanya untuk rujukan, jadi data tidak dimuat naik ke sesi ini. Cipta sesi sebenar (contoh 2026/2027) dengan + Sesi baharu dan muat naik ke sesi itu." }, { status: 400 });
  if (!isRealSession(session) || ![1, 2].includes(term) || ![0, 1, 2, 3].includes(test))
    return NextResponse.json({ error: "Pilih sesi, semester dan diagnostik." }, { status: 400 });

  try {
    const p = await parseDiag(await readUpload(file), user, session, term, test);
    const tests = [...p.byTest.keys()];
    const label = { Semester: term === 1 ? "I / III" : "II / IV", Diagnostik: tests.join(", ") };
    if (!commit) return NextResponse.json({ summary: { ...label, ...p.summary }, warnings: p.warnings });
    if (!p.rows.length) return NextResponse.json({ error: "Tiada markah yang boleh disimpan." }, { status: 400 });
    await tx(async (c) => {
      for (const [k, m] of p.byTest) {
        if (!m.length) continue;
        await c.query(
          `insert into diagnostic(session, term, test, matric, subject, mark, by_user, updated_at)
           select $1, $2, $3, x.matric, x.subject, x.mark, $7, now()
           from unnest($4::text[], $5::text[], $6::numeric[]) as x(matric, subject, mark)
           on conflict (session, term, test, matric, subject)
           do update set mark = excluded.mark, by_user = excluded.by_user, updated_at = now()`,
          [session, term, k, m.map((r) => r.matric), m.map((r) => r.subject), m.map((r) => r.mark), user.code]);
      }
      // Diagnostik 1 of semester I / III is the TOV for Perakaunan, Sains Komputer and SC/DC, so every stored view changes
      if (term === 1 && p.byTest.get(1)?.length) { for (const sql of REFRESH_SQL) await c.query(sql); }
      else { await c.query(`refresh materialized view v_diag`); await c.query(`refresh materialized view v_roster`); }
      await c.query(
        `insert into import_log(session, dataset, file_name, by_user, rows, summary) values ($1, $2, $3, $4, $5, $6)`,
        [session, `diagnostik${tests.join("")}_sem${term}`, file.name, user.code, p.rows.length, { ...p.summary, warnings: p.warnings }]);
    });
    await logForCurrent("upload", `Diagnostik ${label.Diagnostik} Sem ${label.Semester}`, req.nextUrl.pathname);
    dataChanged();
    return NextResponse.json({ committed: true, summary: { ...label, ...p.summary }, warnings: p.warnings });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
