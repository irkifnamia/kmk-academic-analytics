import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import ExcelJS from "exceljs";
import { currentUser, currentSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { loadPupils, applyFilter, parseFilter, unitChoices, effectiveUnits, exportRows, seenResults, namedList, namedNear } from "@/lib/excellence";
import { sessionSlug } from "@/lib/sessionName";

/** JK Kecemerlangan downloads: the student list or the near-miss list, as CSV or Excel, with the page's filters. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !canBoard(user, "kecemerlangan")) return NextResponse.json({ error: "Tiada akses." }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const session = sp.session || (await currentSession()) || "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const f = parseFilter(sp);
  const { list, nearShown } = applyFilter(await loadPupils(session, term), f, await (async () => { const v = await boardUnits(user, "kecemerlangan"); return effectiveUnits(v, f, await unitChoices(v)); })());
  const near = sp.list === "near";
  // Only the results this user may see by name (same rule as the page)
  const seen = await seenResults(session, term, user);
  const rows = near ? exportRows(namedNear(nearShown, seen), f.basis) : exportRows(namedList(list, f, seen).rows.map((p) => ({ p })));
  const name = `kecemerlangan_${near ? `nearmiss_${f.basis}${f.nmsub ? `_${f.nmsub}` : ""}` : f.combo ? `gabungan_${f.combo.replace(/\s+/g, "")}` : "pelajar"}_${sessionSlug(session)}_pspm${term}`;
  const cols = rows.length ? Object.keys(rows[0]) : ["Bil"];

  if (sp.format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(near ? "Near miss" : "Pelajar");
    ws.columns = cols.map((c) => ({ header: c, key: c, width: /Nama|Pensyarah/.test(c) ? 34 : c === "No. Matrik" ? 16 : 11 }));
    ws.addRows(rows);
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 3 }];
    const buf = await wb.xlsx.writeBuffer();
    await logForCurrent("download", `Senarai kecemerlangan (Excel)`, req.nextUrl.pathname + req.nextUrl.search);
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}.xlsx"` } });
  }
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
  await logForCurrent("download", `Senarai kecemerlangan (CSV)`, req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
}
