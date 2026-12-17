import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { logForCurrent } from "@/lib/track";
import { currentUser, pageSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { classStats, rankBy, defaultMetric, sistemAverage, METRICS, type Metric } from "@/lib/classPerf";
import { SISTEM, SISTEM_ORDER } from "@/lib/awards";
import { sessionSlug } from "@/lib/sessionName";

/** Prestasi kelas as Excel: one sheet per sistem, ranked by the chosen figure (same as the page). Every user may download it. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const session = await pageSession(sp.session);
  const { hasT2, teachT2 } = await sessionMeta(session);
  const term = sp.t === "2" && (hasT2 || teachT2) ? 2 : sp.t === "1" ? 1 : hasT2 ? 2 : 1;
  const all = await classStats(session, term);
  const metric: Metric = sp.m && sp.m in METRICS ? (sp.m as Metric) : defaultMetric(all);
  const pick = (sp.sis ?? "").split(",").filter((x) => SISTEM_ORDER.includes(x));
  const ranked = rankBy(all, metric).filter((s) => !pick.length || pick.includes(s.label));
  const cols = (Object.keys(METRICS) as Metric[]).filter((m) => all.some((s) => s[m] !== null));
  const pct = (m: Metric) => METRICS[m].fmt === "pct";

  const wb = new ExcelJS.Workbook();
  for (const l of SISTEM_ORDER.filter((x) => ranked.some((s) => s.label === x))) {
    const ws = wb.addWorksheet((SISTEM[l] ?? l).replace(/[|]/g, "-"));
    ws.addRow([`Prestasi kelas ${SISTEM[l] ?? l} · Sesi ${session} · ${term === 1 ? "Sem I / III" : "Sem II / IV"} · disusun ikut ${METRICS[metric].label}`]).font = { bold: true };
    const head = ws.addRow(["Kedudukan", "Kelas", "Pelajar", ...cols.map((m) => METRICS[m].label)]);
    head.font = { bold: true };
    const g = ranked.filter((s) => s.label === l).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.class.localeCompare(b.class));
    for (const s of g) {
      const row = ws.addRow([s.rank ?? "", s.class, s.n, ...cols.map((m) => (s[m] === null ? "" : pct(m) ? Math.round((s[m] as number) * 1000) / 10 : Math.round((s[m] as number) * 100) / 100))]);
      cols.forEach((m, i) => { row.getCell(4 + i).numFmt = pct(m) ? "0.0" : METRICS[m].fmt === "mark" ? "0.0" : "0.00"; });
    }
    const avg = ws.addRow(["", "Purata KMK", "", ...cols.map((m) => { const v = sistemAverage(all, l, m); return v === null ? "" : pct(m) ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100; })]);
    avg.font = { italic: true };
    ws.addRow([]);
    ws.addRow(["Peratus (%) dalam nilai 0 hingga 100. Kelas dengan nilai sama berkongsi kedudukan."]).font = { italic: true, color: { argb: "FF666666" } };
    ws.columns.forEach((c, i) => { c.width = i === 1 ? 10 : i < 3 ? 11 : 15; });
    ws.views = [{ state: "frozen", ySplit: 2, xSplit: 2 }];
  }
  if (!wb.worksheets.length) wb.addWorksheet("Kelas").addRow(["Tiada kelas untuk pilihan ini."]);
  const buf = await wb.xlsx.writeBuffer();
  await logForCurrent("download", "Prestasi kelas (Excel)", req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(buf as ArrayBuffer, { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="prestasi_kelas_${sessionSlug(session)}_sem${term}_${metric}.xlsx"` } });
}
