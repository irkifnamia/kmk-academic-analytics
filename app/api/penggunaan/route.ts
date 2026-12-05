import { NextResponse, type NextRequest } from "next/server";
import { realUser } from "@/lib/session";
import { q } from "@/lib/db";

const TZ = "Asia/Kuala_Lumpur";

/** Usage log as CSV, for the admin Penggunaan page. */
export async function GET(req: NextRequest) {
  const user = await realUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin sahaja." }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const days = Math.min(366, Math.max(1, Number(sp.get("d")) || 30));
  const adm = sp.get("adm") === "1", unit = sp.get("u") ?? "";
  const rows = await q<Record<string, string | null>>(
    `select to_char(a.at at time zone '${TZ}', 'YYYY-MM-DD HH24:MI:SS') masa, s.code kod, s.name nama, coalesce(s.unit, '') unit, coalesce(u.jabatan, '') jabatan,
       s.role peranan, coalesce(a.role, '') dilihat_sebagai, a.kind jenis, a.page halaman, coalesce(a.path, '') alamat, coalesce(a.device, '') peranti
     from access_log a join staff s on s.id = a.staff_id left join unit u on u.code = s.unit
     where a.at >= ((now() at time zone '${TZ}')::date - ($1::int - 1)) at time zone '${TZ}'
       and ($2::boolean or s.role <> 'admin') and ($3 = '' or coalesce(s.unit, '—') = $3)
     order by a.at desc`, [days, adm, unit]);
  const cols = ["masa", "kod", "nama", "unit", "jabatan", "peranan", "dilihat_sebagai", "jenis", "halaman", "alamat", "peranti"];
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="penggunaan_${days}hari_${today}.csv"` } });
}
