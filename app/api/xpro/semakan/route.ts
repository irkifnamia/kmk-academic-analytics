import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent } from "@/lib/track";
import ExcelJS from "exceljs";
import { pick, picks } from "@/lib/multi";
import { currentUser, pageSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, awardClasses, awardsFor, byJurusan, JURUSAN_ORDER, sapText, sapLabels, AWARD_NAME, SISTEM, SISTEM_ORDER } from "@/lib/awards";
import { sessionSlug } from "@/lib/sessionName";

/** JK XPRO checking sheet: every lecturer in scope with the figures behind each award, plus the class breakdown. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !canBoard(user, "xpro")) return NextResponse.json({ error: "Tiada akses." }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const session = await pageSession(sp.session);
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const units = await boardUnits(user, "xpro");
  const [all, cls] = await Promise.all([lecturerAwards(session, term, undefined, units), awardClasses(session, term, units)]);
  const sis = pick(sp.sis, SISTEM_ORDER), sub = picks(sp.sub);
  const jr = pick(sp.jur, JURUSAN_ORDER);
  const rows = byJurusan(all.filter((r) => (!sis || picks(sis).includes(r.aliran_label)) && (!sub.length || sub.includes(r.subject))), jr);
  const kinds = awardsFor(term);
  const num = (v: string | null) => (v === null ? null : Number(v));

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Semakan");
  ws.columns = [
    { header: "Kod", key: "code", width: 8 }, { header: "Pensyarah", key: "name", width: 38 }, { header: "Unit", key: "unit", width: 18 },
    { header: "Subjek", key: "subject", width: 8 }, { header: "Sistem", key: "sistem", width: 9 }, { header: "Pelajar", key: "n", width: 8 },
    { header: "Min NG", key: "ng", width: 9 }, { header: "Min BMKPM", key: "bmkpm", width: 11 }, { header: "Beza BMKPM", key: "beza", width: 11 },
    { header: "Lonjakan", key: "lj", width: 9 }, { header: "Band", key: "band", width: 6 }, { header: "Kedudukan Sapphire (jurusan)", key: "rank", width: 30 },
    ...kinds.map((k) => ({ header: AWARD_NAME[k], key: k, width: k === "sapphire" ? 26 : 10 })),
  ];
  // Same order as the table opens in: lecturer full name, then subject and sistem.
  const byName = (a: { name: string; code: string }, b: { name: string; code: string }) => a.name.localeCompare(b.name, "ms", { sensitivity: "base" }) || a.code.localeCompare(b.code);
  rows.sort((a, b) => byName(a, b) || a.subject.localeCompare(b.subject) || SISTEM_ORDER.indexOf(a.aliran_label) - SISTEM_ORDER.indexOf(b.aliran_label));
  for (const r of rows) {
    ws.addRow({
      code: r.code, name: r.name, unit: r.unit, subject: r.subject, sistem: SISTEM[r.aliran_label], n: r.n,
      ng: num(r.ng), bmkpm: num(r.bmkpm), beza: r.bmkpm === null ? null : Math.round((Number(r.ng) - Number(r.bmkpm)) * 100) / 100,
      lj: num(r.lonjakan), band: r.band, rank: sapText(r),
      ...Object.fromEntries(kinds.map((k) => [k, r[k] ? (k === "sapphire" ? sapLabels(r).map((x) => x.replace("Sapphire ", "")).join("; ") : "Ya") : ""])),
    });
  }
  const ws2 = wb.addWorksheet("Kelas");
  ws2.columns = [
    { header: "Kod", key: "code", width: 8 }, { header: "Pensyarah", key: "name", width: 38 }, { header: "Subjek", key: "subject", width: 8 },
    { header: "Sistem", key: "sistem", width: 9 }, { header: "Kelas", key: "class", width: 9 }, { header: "Pelajar", key: "n", width: 8 },
    { header: "Min NG", key: "ng", width: 9 }, { header: "Lonjakan", key: "lj", width: 9 },
  ];
  for (const r of rows) for (const c of cls.filter((c) => c.staff_id === r.staff_id && c.subject === r.subject && c.aliran_label === r.aliran_label)) {
    ws2.addRow({ code: r.code, name: r.name, subject: r.subject, sistem: SISTEM[r.aliran_label], class: c.class, n: c.n, ng: num(c.ng), lj: num(c.lonjakan) });
  }
  for (const w of [ws, ws2]) { w.getRow(1).font = { bold: true }; w.views = [{ state: "frozen", ySplit: 1, xSplit: 2 }]; }
  for (const k of ["ng", "bmkpm", "beza", "lj"]) ws.getColumn(k).numFmt = "0.00";
  for (const k of ["ng", "lj"]) ws2.getColumn(k).numFmt = "0.00";

  const buf = await wb.xlsx.writeBuffer();
  const name = `xpro_semakan_${sessionSlug(session)}_pspm${term}${sub.length ? `_${sub.join("-")}` : units ? `_${units.join("-").replace(/\s+/g, "")}` : ""}.xlsx`;
  await logForCurrent("download", "XPRO: semakan (Excel)", req.nextUrl.pathname + req.nextUrl.search);
  return new NextResponse(buf as ArrayBuffer, { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}"` } });
}
