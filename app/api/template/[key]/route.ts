import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { currentUser } from "@/lib/session";
import { datasetByKey, referenceRows } from "@/lib/importers/datasets";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin sahaja." }, { status: 403 });
  const ds = datasetByKey((await params).key);
  if (!ds?.template) return NextResponse.json({ error: "Tiada templat." }, { status: 404 });

  const wb = new ExcelJS.Workbook();
  const head = (ws: ExcelJS.Worksheet, cols: string[]) => {
    ws.addRow(cols);
    ws.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F4C5C" } };
    });
    ws.columns.forEach((c, i) => { c.width = Math.max(14, cols[i].length + 4); });
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  const ws = wb.addWorksheet(ds.template.sheet);
  head(ws, ds.template.columns);
  if (ds.key === "rujukan") {
    const ref = await referenceRows();
    for (const s of ref.subjects) ws.addRow([s.code, s.unit ?? "", s.jabatan ?? "", s.counted ? "YA" : "TIDAK", s.spm ?? ""]);
    const wa = wb.addWorksheet("ALIRAN");
    head(wa, ["KOD ALIRAN", "JURUSAN", "SISTEM", "PERINGKAT"]);
    for (const a of ref.aliran) wa.addRow([a.code, a.jurusan, a.programme, a.stage]);
  } else {
    for (const r of ds.template.example) ws.addRow(r);
  }
  if (ds.key === "item") {
    const wi = wb.addWorksheet("MAKLUMAT");
    head(wi, ["NAMA PENILAIAN", "KOD SUBJEK", "SEM"]);
    wi.addRow(["Ujian 1 SM015", "SM", 1]);
    const wt = wb.addWorksheet("ITEM");
    head(wt, ["NO SOALAN", "MARKAH PENUH", "TOPIK"]);
    wt.addRow([1, 2, "Nombor & set"]); wt.addRow([2, 4, "Persamaan"]); wt.addRow([3, 2, "Fungsi"]);
  }
  const wn = wb.addWorksheet("NOTA");
  wn.addRow([`Templat: ${ds.title}`]).font = { bold: true };
  wn.addRow([ds.help]);
  for (const n of ds.template.notes) wn.addRow([n]);
  wn.getColumn(1).width = 110;

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="templat_${ds.key}.xlsx"`,
    },
  });
}
