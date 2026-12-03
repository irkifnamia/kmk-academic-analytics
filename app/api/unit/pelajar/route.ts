import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { currentUser, currentSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { unitChoices, unitSubjects, loadStudents, parseStudentFilter, EXAM_LABEL, type Exam } from "@/lib/unit";

/** Unit page: download the filtered student list (one row per student × subject) as Excel or CSV. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const units = await unitChoices(user);
  const unit = units.includes(sp.u ?? "") ? sp.u : user.unit && units.includes(user.unit) ? user.unit : units[0];
  if (!unit) return NextResponse.json({ error: "Tiada akses." }, { status: 403 });
  const session = sp.session || (await currentSession()) || "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const exam: Exam = ["d1", "d2", "pspm"].includes(sp.ex) ? (sp.ex as Exam) : "pspm";
  const subs = await unitSubjects(unit);
  const scope = {
    session, term, unit,
    sis: SISTEM_ORDER.includes(sp.sis ?? "") ? sp.sis : "",
    sub: subs.includes(sp.sub ?? "") ? sp.sub : "",
    jur: JURUSAN_ORDER.includes(sp.jur ?? "") ? sp.jur : "",
  };
  const { rows } = await loadStudents(exam, scope, parseStudentFilter(sp));
  const ex = EXAM_LABEL[exam];
  const out = rows.map((r, i) => ({
    Bil: i + 1, "No. Matrik": r.matric, Nama: r.student_name, Kelas: r.class, Sistem: SISTEM[r.aliran_label] ?? r.aliran_label,
    Jurusan: jur(r.jurusan), Subjek: r.subject, TOV: r.tov_grade ?? "Tiada TOV", Sasaran: r.etr_grade ?? "",
    "Diagnostik 1": r.d1 ?? "", "Markah D1": r.d1mark === null ? "" : Number(r.d1mark),
    "Diagnostik 2": r.d2 ?? "", "Markah D2": r.d2mark === null ? "" : Number(r.d2mark), PSPM: r.pspm ?? "",
    [`NG ${ex}`]: r.ng === null ? "" : Number(r.ng),
    [`Lonjakan ${ex}`]: r.score === null ? "" : Math.round(Number(r.score) * 100) / 100,
    [`Band ${ex}`]: r.band ?? "",
    "Capai sasaran": r.etr_grade === null ? "Tiada TOV" : gradeAtLeast(r.grade, r.etr_grade) ? "Ya" : "Belum",
    PNGS: r.pngs === null ? "" : Number(r.pngs),
  }));
  const name = ["unit", unit.toLowerCase().replace(/\s+/g, "-"), scope.sub, sp.kelas, exam, session.replace("/", "-"), `sem${term}`].filter(Boolean).join("_");
  const cols = out.length ? Object.keys(out[0]) : ["Bil"];

  if (sp.format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Pelajar");
    ws.columns = cols.map((c) => ({ header: c, key: c, width: c === "Nama" ? 40 : c === "No. Matrik" ? 16 : c === "Bil" ? 6 : 13 }));
    ws.addRows(out);
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 3 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}.xlsx"` } });
  }
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...out.map((r) => cols.map((c) => esc((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
}

const ORDER = ["F", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A"];
const gradeAtLeast = (g: string, target: string) => ORDER.indexOf(g) >= ORDER.indexOf(target);
