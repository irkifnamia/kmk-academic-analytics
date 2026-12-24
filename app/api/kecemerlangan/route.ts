import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import ExcelJS from "exceljs";
import { currentUser, pageSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { loadPupils, applyFilter, parseFilter, unitChoices, effectiveUnits, exportRows, seenResults, namedList, namedNear } from "@/lib/excellence";
import { sessionSlug } from "@/lib/sessionName";
import { loadGlam, glamAnalysis, glamNamed, glamExportRows } from "@/lib/glam";

/** JK Kecemerlangan downloads: the student list, the near-miss list or the GLAM participant list, as CSV or Excel, with the page's filters. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !canBoard(user, "kecemerlangan")) return NextResponse.json({ error: "Tiada akses." }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const session = await pageSession(sp.session);
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const f = parseFilter(sp);
  const units = await (async () => { const v = await boardUnits(user, "kecemerlangan"); return effectiveUnits(v, f, await unitChoices(v)); })();
  const { base, list, nearShown } = applyFilter(await loadPupils(session, term), f, units);
  const near = sp.list === "near", glam = sp.list === "glam";
  // Only the results this user may see by name (same rule as the page)
  const seen = await seenResults(session, term, user);
  let rows: Record<string, string | number>[], name: string;
  if (glam) {
    // GLAM tab: one subject (gsub) and one TOV → PSPM move (gmv), as on the page
    const g = glamAnalysis(base, await loadGlam(session, term), units, sp.gsub ?? "");
    rows = glamExportRows(glamNamed(g.glam, seen, ["naik", "sama", "turun"].includes(sp.gmv ?? "") ? sp.gmv : ""));
    name = `kecemerlangan_glam${sp.gsub ? `_${sp.gsub}` : ""}_${sessionSlug(session)}_pspm${term}`;
  } else {
    rows = near ? exportRows(namedNear(nearShown, seen), f.basis) : exportRows(namedList(list, f, seen).rows.map((p) => ({ p })));
    name = `kecemerlangan_${near ? `nearmiss_${f.basis}${f.nmsub ? `_${f.nmsub}` : ""}` : f.combo ? `gabungan_${f.combo.replace(/\s+/g, "")}` : "pelajar"}_${sessionSlug(session)}_pspm${term}`;
  }
  const cols = rows.length ? Object.keys(rows[0]) : ["Bil"];

  if (sp.format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(glam ? "GLAM" : near ? "Near miss" : "Pelajar");
    ws.columns = cols.map((c) => ({ header: c, key: c, width: /Nama|Pensyarah/.test(c) ? 34 : c === "No. Matrik" ? 16 : 11 }));
    ws.addRows(rows);
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 3 }];
    const buf = await wb.xlsx.writeBuffer();
    await logForCurrent("download", glam ? `Senarai GLAM (Excel)` : `Senarai kecemerlangan (Excel)`, req.nextUrl.pathname + req.nextUrl.search);
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}.xlsx"` } });
  }
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
  await logForCurrent("download", glam ? `Senarai GLAM (CSV)` : `Senarai kecemerlangan (CSV)`, req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
}
