import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/session";
import { q } from "@/lib/db";
import { readWorkbook } from "@/lib/importers/excel";
import { parsePspm } from "@/lib/importers/pspm";
import { parseMaster } from "@/lib/importers/master";
import { commitPspm, commitMaster } from "@/lib/importers/commit";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin sahaja." }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file");
  const kind = String(form.get("kind"));
  const mode = String(form.get("mode")) === "commit" ? "commit" : "preview";
  if (!(file instanceof File)) return NextResponse.json({ error: "Tiada fail." }, { status: 400 });

  try {
    const book = await readWorkbook(await file.arrayBuffer());

    if (kind === "pspm") {
      const known = new Set((await q<{ code: string }>(`select code from aliran`)).map((r) => r.code));
      const p = parsePspm(book, known);
      if (mode === "preview") {
        return NextResponse.json({
          kind, session: p.session, sheets: p.sheets, students: p.students.length,
          results: p.results.length, warnings: p.warnings,
        });
      }
      if (!p.sheets.length) return NextResponse.json({ error: "Tiada helaian keputusan dikenal pasti." }, { status: 400 });
      return NextResponse.json({ committed: true, ...(await commitPspm(p, user.name)) });
    }

    if (kind === "master") {
      const session = String(form.get("session") ?? "").trim();
      if (!/^\d{4}\/\d{4}$/.test(session))
        return NextResponse.json({ error: "Sesi mesti dalam format 2025/2026." }, { status: 400 });
      const m = parseMaster(book);
      if (mode === "preview") {
        return NextResponse.json({
          kind, session, profiles: m.profiles.length, tov: m.tov.length,
          lecturers: new Set(m.teaching.map((t) => t.lecturer)).size, teaching: m.teaching.length,
          classes: m.classes.length, benchmarks: m.benchmarks.length, warnings: m.warnings,
        });
      }
      return NextResponse.json({ committed: true, ...(await commitMaster(m, session, user.name)) });
    }

    return NextResponse.json({ error: "Jenis import tidak dikenali." }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: `Gagal membaca/menyimpan: ${(e as Error).message}` }, { status: 500 });
  }
}
