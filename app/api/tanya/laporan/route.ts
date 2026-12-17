import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/session";
import { aiReady, NO_KEY, writeReport } from "@/lib/tanya/ai";
import { runQuery, personIn, useQuota, TanyaError } from "@/lib/tanya/run";
import { checkAggregateSql, REPORT_ROWS } from "@/lib/tanya/check";
import { fail, field } from "@/lib/tanya/respond";

export const maxDuration = 120;

/**
 * Tanya data: an AI-written Malay report on an answer. The AI sees the column names and the figures only:
 * the query may count people but not list them, at most REPORT_ROWS rows, and no cell may hold a student's
 * matric number or name or a lecturer's code or name.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
    if (!aiReady()) return NextResponse.json({ error: NO_KEY }, { status: 503 });
    const body = await req.json().catch(() => null);
    const sql = field(body, "sql", 6000), soalan = field(body, "soalan", 500), tajuk = field(body, "tajuk", 200);
    const agg = checkAggregateSql(sql);
    if (!agg.ok) throw new TanyaError(agg.error);
    if (await personIn([soalan, tajuk])) throw new TanyaError("Soalan ini menyebut nama, no. matrik atau kod seseorang, jadi laporan tidak ditulis.");
    const a = await runQuery(user, sql, REPORT_ROWS);
    if (a.more) throw new TanyaError(`Laporan hanya ditulis untuk jawapan sehingga ${REPORT_ROWS} baris. Cuba soalan yang lebih ringkas, contohnya ikut unit atau kelas.`);
    if (!a.rows.length) throw new TanyaError("Tiada data untuk ditulis dalam laporan.");
    const cells = a.rows.flatMap((r) => r.filter((v): v is string => typeof v === "string"));
    if (await personIn(cells)) throw new TanyaError("Jawapan ini mengandungi nama, no. matrik atau kod seseorang. Laporan hanya ditulis daripada jumlah dan peratus.");
    await useQuota(user, "laporan");
    const laporan = await writeReport(soalan, tajuk, a);
    return NextResponse.json({ laporan });
  } catch (e) {
    return fail(e);
  }
}
