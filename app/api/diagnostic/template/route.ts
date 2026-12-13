import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import ExcelJS from "exceljs";
import { uploadUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { canUploadDiag, DIAG_COLUMNS } from "@/lib/diagnostic/upload";

/**
 * Pre-filled template: one row per student and subject this user may upload for (admin: all; KU: own unit;
 * lecturer: own classes), with any mark already saved. Fill MARKAH (%) and upload.
 */
export async function GET(req: NextRequest) {
  const user = await uploadUser();
  if (!user || !canUploadDiag(user)) return NextResponse.json({ error: "Tiada akses." }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const session = sp.get("session") || (await currentSession()) || "";
  const term = sp.get("term") === "2" ? 2 : 1, test = [2, 3].includes(Number(sp.get("test"))) ? Number(sp.get("test")) : 1;

  const rows = await q<{ matric: string; name: string; class: string; subject: string; mark: string | null }>(
    `select e.matric, s.name, e.class, tc.subject, d.mark
     from teaching tc
     join staff st on st.id = tc.staff_id
     join subject sub on sub.code = tc.subject and sub.counted
     join enrolment e on e.session = tc.session and e.term = tc.term and e.class = tc.class
     join student s on s.matric = e.matric
     left join diagnostic d on d.session = tc.session and d.term = tc.term and d.test = $3 and d.matric = e.matric and d.subject = tc.subject
     where tc.session = $1 and tc.term = $2
       and ($4 = 'admin' or ($4 = 'ketua_unit' and sub.unit = $5) or ($4 = 'lecturer' and tc.staff_id = $6))
     group by e.matric, s.name, e.class, tc.subject, d.mark
     order by tc.subject, e.class, s.name`,
    [session, term, test, user.role, user.unit ?? "", user.id]);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`D${test} SEM${term}`);
  ws.addRow(DIAG_COLUMNS);
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B2266" } };
  });
  for (const r of rows) ws.addRow([r.matric, r.name, r.class, r.subject, r.mark === null ? null : Number(r.mark)]);
  ws.columns = [{ width: 16 }, { width: 44 }, { width: 10 }, { width: 12 }, { width: 13 }];
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const wn = wb.addWorksheet("NOTA");
  for (const n of [
    `Diagnostik ${test} · Semester ${term === 1 ? "I / III" : "II / IV"} · Sesi ${session}`,
    "Isi lajur MARKAH (%) sahaja (0–100). Baris tanpa markah diabaikan.",
    "Muat naik semula akan menggantikan markah pelajar yang ada dalam fail; pelajar lain tidak berubah.",
    "Gred dikira automatik: A 80–100, A- 75–79, B+ 70–74, B 65–69, B- 60–64, C+ 55–59, C 50–54, C- 45–49, D+ 40–44, D 35–39, F 0–34.",
    "Fail CSV juga diterima (lajur yang sama).",
  ]) wn.addRow([n]);
  wn.getColumn(1).width = 110;

  const buf = await wb.xlsx.writeBuffer();
  await logForCurrent("download", "Templat diagnostik", req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="diagnostik${test}_sem${term}_${user.code}.xlsx"`,
    },
  });
}
