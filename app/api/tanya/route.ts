import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/session";
import { aiReady, NO_KEY, planQuery } from "@/lib/tanya/ai";
import { runQuery, personIn, useQuota, TanyaError } from "@/lib/tanya/run";
import { checkAggregateSql, REPORT_ROWS } from "@/lib/tanya/check";
import { fail, field } from "@/lib/tanya/respond";

export const maxDuration = 120;
/** Rows shown on the page (the Excel download may hold more). */
const SHOW = 1000;

/** Tanya data: a question in Malay → the AI writes a query → KAAS runs it as this user → table + chart. */
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sila log masuk." }, { status: 401 });
    if (!aiReady()) return NextResponse.json({ error: NO_KEY }, { status: 503 });
    const soalan = field(await req.json().catch(() => null), "soalan", 500);
    if (soalan.length < 4) throw new TanyaError("Tulis soalan anda dahulu.");
    const who = await personIn([soalan]);
    if (who) throw new TanyaError("Soalan ini nampaknya menyebut nama, no. matrik atau kod seseorang. Soalan dihantar kepada AI, jadi tulis soalan tanpa nama atau no. matrik (contoh: \"senarai pelajar kelas S5 yang gagal SM\").");
    await useQuota(user, "soalan");

    let plan = await planQuery(user, soalan);
    if (!plan.boleh) return NextResponse.json({ jenis: "tidak", sebab: plan.sebab || "Soalan ini tidak dapat dijawab daripada data KAAS." });
    let answer;
    try {
      answer = await runQuery(user, plan.sql, SHOW);
    } catch (e) {
      if (!(e instanceof TanyaError) || !e.forAi) throw e;
      plan = await planQuery(user, soalan, { sql: plan.sql, error: e.forAi });
      if (!plan.boleh) return NextResponse.json({ jenis: "tidak", sebab: plan.sebab || "Soalan ini tidak dapat dijawab daripada data KAAS." });
      answer = await runQuery(user, plan.sql, SHOW);
    }
    const laporan = checkAggregateSql(plan.sql).ok && answer.rows.length <= REPORT_ROWS && answer.rows.length > 0;
    return NextResponse.json({ jenis: "jawapan", tajuk: plan.tajuk, penjelasan: plan.penjelasan, sql: plan.sql, carta: plan.carta, ...answer, laporan });
  } catch (e) {
    return fail(e);
  }
}
