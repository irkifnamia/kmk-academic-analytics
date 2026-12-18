import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { logForCurrent } from "@/lib/track";
import { currentUser, pageSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { classStats, rankBy, defaultMetric, sistemAverage, METRICS, type Metric, CLASS_GROUP_ORDER, groupName, groupsIn,
  prestasiSubjects, sessionJurusan } from "@/lib/classPerf";
import { picks } from "@/lib/multi";
import { jur } from "@/lib/awards";
import { sessionSlug } from "@/lib/sessionName";

/**
 * Prestasi kelas as Excel: one sheet per sistem, ranked by the chosen figure (same as the page). Every user may download it.
 * Filters as on the page: sis (class groups), sub (only subjects this user may pick, prestasiSubjects), jur.
 */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const session = await pageSession(sp.session);
  const { hasT2, teachT2 } = await sessionMeta(session);
  const term = sp.t === "2" && (hasT2 || teachT2) ? 2 : sp.t === "1" ? 1 : hasT2 ? 2 : 1;
  const [subOk, jurOk] = await Promise.all([prestasiSubjects(user, session), sessionJurusan(session)]);
  const subs = picks(sp.sub).filter((x) => subOk.includes(x)), jurs = picks(sp.jur).filter((x) => jurOk.includes(x));
  const all = await classStats(session, term, { subs, jurs });
  const cols = (Object.keys(METRICS) as Metric[]).filter((m) => all.some((s) => s[m] !== null));
  const metric: Metric = sp.m && sp.m in METRICS && cols.includes(sp.m as Metric) ? (sp.m as Metric) : defaultMetric(all);
  const pick = picks(sp.sis).filter((x) => CLASS_GROUP_ORDER.includes(x));
  const ranked = rankBy(all, metric).filter((s) => !pick.length || pick.includes(s.label));
  const avgName = subs.length || jurs.length ? "Purata pilihan" : "Purata KMK";
  const note = [subs.length ? `subjek ${subs.join(", ")}` : "", jurs.length ? `jurusan ${jurs.map(jur).join(", ")}` : ""].filter(Boolean).join(" · ");
  const pct = (m: Metric) => METRICS[m].fmt === "pct";

  const wb = new ExcelJS.Workbook();
  for (const l of groupsIn(ranked.map((s) => s.label))) {
    const ws = wb.addWorksheet(groupName(l).replace(/[|]/g, "-").replace(" & ", " + ").slice(0, 31));
    ws.addRow([`Prestasi kelas ${groupName(l)} · Sesi ${session} · ${term === 1 ? "Sem I / III" : "Sem II / IV"} · disusun ikut ${METRICS[metric].label}${note ? ` · ditapis: ${note}` : ""}`]).font = { bold: true };
    const head = ws.addRow(["Kedudukan", "Kelas", "Pelajar", ...cols.map((m) => METRICS[m].label)]);
    head.font = { bold: true };
    const g = ranked.filter((s) => s.label === l).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.class.localeCompare(b.class));
    for (const s of g) {
      const row = ws.addRow([s.rank ?? "", s.class, s.n, ...cols.map((m) => (s[m] === null ? "" : pct(m) ? Math.round((s[m] as number) * 1000) / 10 : Math.round((s[m] as number) * 100) / 100))]);
      cols.forEach((m, i) => { row.getCell(4 + i).numFmt = pct(m) ? "0.0" : METRICS[m].fmt === "mark" ? "0.0" : "0.00"; });
    }
    const avg = ws.addRow(["", avgName, "", ...cols.map((m) => { const v = sistemAverage(all, l, m); return v === null ? "" : pct(m) ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100; })]);
    avg.font = { italic: true };
    ws.addRow([]);
    ws.addRow([`Peratus (%) dalam nilai 0 hingga 100. Kelas dengan nilai sama berkongsi kedudukan.${subs.length ? " PNGS merangkumi semua subjek, jadi tidak disertakan bila subjek ditapis." : ""}`]).font = { italic: true, color: { argb: "FF666666" } };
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
