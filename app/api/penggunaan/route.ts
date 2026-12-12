import { NextResponse, type NextRequest } from "next/server";
import { picks } from "@/lib/multi";
import { realUser } from "@/lib/session";
import { q } from "@/lib/db";

const TZ = "Asia/Kuala_Lumpur";

/** Usage log as CSV, for the admin Penggunaan page. */
export async function GET(req: NextRequest) {
  const user = await realUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin sahaja." }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  let from = iso(sp.get("dari")) ?? today, to = iso(sp.get("hingga")) ?? today;
  if (from > to) [from, to] = [to, from];
  const adm = sp.get("adm") === "1", unit = picks(sp.getAll("u")).join(",");
  const rows = await q<Record<string, string | null>>(
    `select to_char(a.at at time zone '${TZ}', 'YYYY-MM-DD HH24:MI:SS') masa, s.code kod, s.name nama, coalesce(s.unit, '') unit, coalesce(u.jabatan, '') jabatan,
       s.role peranan, coalesce(a.role, '') dilihat_sebagai, a.kind jenis, a.page halaman, coalesce(a.path, '') alamat, coalesce(a.device, '') peranti
     from access_log a join staff s on s.id = a.staff_id left join unit u on u.code = s.unit
     where a.at >= ($1::date)::timestamp at time zone '${TZ}' and a.at < ($4::date + 1)::timestamp at time zone '${TZ}'
       and ($2::boolean or s.role <> 'admin') and ($3::text = '' or coalesce(s.unit, '—') = any(string_to_array($3::text, ',')))
     order by a.at desc`, [from, adm, unit, to]);
  const cols = ["masa", "kod", "nama", "unit", "jabatan", "peranan", "dilihat_sebagai", "jenis", "halaman", "alamat", "peranti"];
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="penggunaan_${from}_${to}.csv"` } });
}
