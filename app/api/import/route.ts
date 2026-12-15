import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import { realUser } from "@/lib/session";
import { tx, dataChanged } from "@/lib/db";
import { readWorkbook } from "@/lib/importers/excel";
import { datasetByKey } from "@/lib/importers/datasets";
import { REFRESH_SQL } from "@/lib/lecturers";
import { isDemo, isRealSession } from "@/lib/sessionName";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const user = await realUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin sahaja." }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file");
  const ds = datasetByKey(String(form.get("dataset")));
  const session = String(form.get("session") ?? "");
  const commit = String(form.get("mode")) === "commit";
  if (!ds) return NextResponse.json({ error: "Dataset tidak dikenali." }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "Tiada fail." }, { status: 400 });
  if (ds.perSession && isDemo(session)) return NextResponse.json({ error: "Sesi demo hanya untuk rujukan, jadi data tidak dimuat naik ke sesi ini. Cipta sesi sebenar (contoh 2026/2027) dengan + Sesi baharu dan muat naik ke sesi itu." }, { status: 400 });
  if (ds.perSession && !isRealSession(session)) return NextResponse.json({ error: "Pilih sesi dahulu." }, { status: 400 });

  try {
    const parsed = await ds.parse(await readWorkbook(await file.arrayBuffer()), session);
    if (!commit) return NextResponse.json({ summary: parsed.summary, warnings: parsed.warnings });
    const saved = await tx(async (c) => {
      // Names the upload in the Kelas page's change record (read by the enrolment trigger and lib/classLog.ts)
      await c.query(`select set_config('kas.source', $1, true)`, [`Muat naik ${ds.title} (${user.code})`]);
      const out = await ds.commit(c, parsed.data, session);
      // Re-compute the stored analytics (TOV, Sasaran, score, band) so pages stay fast
      for (const sql of REFRESH_SQL) await c.query(sql);
      await c.query(
        `insert into import_log(session, dataset, file_name, by_user, rows, summary) values ($1,$2,$3,$4,$5,$6)`,
        [ds.perSession ? session : null, ds.key, file.name, user.code,
         Array.isArray(parsed.data) ? parsed.data.length : null, { ...parsed.summary, warnings: parsed.warnings }]);
      return out;
    });
    await logForCurrent("upload", `Data: ${ds.title}`, req.nextUrl.pathname);
    dataChanged();
    return NextResponse.json({ committed: true, summary: { ...parsed.summary, ...saved }, warnings: parsed.warnings });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: `Gagal: ${(e as Error).message}` }, { status: 500 });
  }
}
