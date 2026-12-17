import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { currentUser } from "@/lib/session";
import { runQuery } from "@/lib/tanya/run";
import { logForCurrent } from "@/lib/track";
import { fail, field } from "@/lib/tanya/respond";
import { colLabel as label } from "@/lib/tanya/format";

/** Most rows in a download. */
const MAX = 20000;

/**
 * Tanya data answer as Excel. The page sends the query back; KAAS checks and runs it again as this user
 * (same checks and role limits as the question itself), so a download shows nothing the page could not. No AI call.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
    const body = await req.json().catch(() => null);
    const sql = field(body, "sql", 6000), tajuk = field(body, "tajuk", 200) || "Tanya data", soalan = field(body, "soalan", 500);
    const a = await runQuery(user, sql, MAX);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Jawapan");
    ws.addRow([tajuk]).font = { bold: true, size: 13 };
    if (soalan) ws.addRow([`Soalan: ${soalan}`]).font = { italic: true, color: { argb: "FF555555" } };
    ws.addRow([`Dijana oleh KAAS (Tanya data) pada ${new Date().toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur" })}`]).font = { italic: true, color: { argb: "FF888888" } };
    ws.addRow([]);
    const head = ws.addRow(a.columns.map(label));
    head.font = { bold: true };
    const top = ws.rowCount;
    for (const r of a.rows) ws.addRow(r.map((v) => (typeof v === "boolean" ? (v ? "Ya" : "Tidak") : v)));
    if (a.more) ws.addRow([`Hanya ${MAX} baris pertama.`]).font = { italic: true };
    ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(10, label(a.columns[i] ?? "").length + 2, ...a.rows.slice(0, 200).map((r) => String(r[i] ?? "").length + 2))); });
    ws.views = [{ state: "frozen", ySplit: top }];
    const buf = await wb.xlsx.writeBuffer();
    await logForCurrent("download", "Tanya data (Excel)", "/tanya");
    const name = tajuk.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60) || "tanya_data";
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}.xlsx"` } });
  } catch (e) {
    return fail(e);
  }
}
