import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import ExcelJS from "exceljs";
import { currentUser, currentSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { unitChoices, unitSubjects, loadStudents, parseStudentFilter, gabText } from "@/lib/unit";
import { pick, picks } from "@/lib/multi";
import { sessionSlug } from "@/lib/sessionName";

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
  const subs = await unitSubjects(unit);
  const scope = {
    session, term, unit,
    sis: pick(sp.sis, SISTEM_ORDER), sub: pick(sp.sub, subs), jur: pick(sp.jur, JURUSAN_ORDER),
  };
  const { rows } = await loadStudents(scope, parseStudentFilter(sp), user);
  const out = rows.map((r, i) => ({
    Bil: i + 1, "No. Matrik": r.matric, Nama: r.student_name, Kelas: r.class, Sistem: SISTEM[r.aliran_label] ?? r.aliran_label,
    Jurusan: jur(r.jurusan), Subjek: r.subject, TOV: r.tov_grade ?? "Tiada TOV", Sasaran: r.etr_grade ?? "",
    "Diagnostik 1": r.d1 ?? "", "Markah D1": r.d1mark === null ? "" : Number(r.d1mark),
    "Diagnostik 2": r.d2 ?? "", "Markah D2": r.d2mark === null ? "" : Number(r.d2mark),
    "Diagnostik 3": r.d3 ?? "", "Markah D3": r.d3mark === null ? "" : Number(r.d3mark), PSPM: r.pspm ?? "",
    "NG PSPM": r.ng === null ? "" : Number(r.ng),
    Lonjakan: r.score === null ? "" : Math.round(Number(r.score) * 100) / 100,
    Band: r.band ?? "",
    "Capai sasaran": r.etr_grade === null ? "Tiada TOV" : !r.pspm ? "" : gradeAtLeast(r.pspm, r.etr_grade) ? "Ya" : "Tidak",
    "Gabungan TOV": gabText(r.gab_tov, r.combo_tov), "Gabungan TOV (gred)": r.combo_tov ?? "",
    "Gabungan PSPM": gabText(r.gab_pspm, r.combo_pspm), "Gabungan PSPM (gred)": r.combo_pspm ?? "",
    PNGS: r.pngs === null ? "" : Number(r.pngs),
    PNGK: r.pngk === null ? "" : Number(r.pngk),
  }));
  const name = ["unit", unit.toLowerCase().replace(/\s+/g, "-"), picks(scope.sub).join("-"), picks(sp.kelas).slice(0, 3).join("-").replace(/[^\w-]/g, ""), sessionSlug(session), `sem${term}`].filter(Boolean).join("_");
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
    await logForCurrent("download", `Senarai pelajar unit (Excel)`, req.nextUrl.pathname + req.nextUrl.search);
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}.xlsx"` } });
  }
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...out.map((r) => cols.map((c) => esc((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
  await logForCurrent("download", `Senarai pelajar unit (CSV)`, req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
}

const ORDER = ["F", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A"];
const gradeAtLeast = (g: string, target: string) => ORDER.indexOf(g) >= ORDER.indexOf(target);
