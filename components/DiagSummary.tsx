import Link from "next/link";
import { qc as q } from "@/lib/db";
import { Card, fmt, Go } from "./ui";

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };

type Row = { label: string | null; n: number; m1: string | null; m2: string | null; m3: string | null; pass1: string | null; pass2: string | null; pass3: string | null; pspm: string | null };

/** Diagnostik 1 → 2 (→ 3) by programme for one semester (whole college, no names). Renders nothing until marks exist. */
export async function DiagSummary({ session, term, className = "" }: { session: string; term: number; className?: string }) {
  const rows = await q<Row>(
    `select d.aliran_label label, count(distinct d.matric)::int n,
            avg(d.mark) filter (where d.test = 1) m1, avg(d.mark) filter (where d.test = 2) m2, avg(d.mark) filter (where d.test = 3) m3,
            100.0 * avg(d.is_pass::int) filter (where d.test = 1) pass1, 100.0 * avg(d.is_pass::int) filter (where d.test = 2) pass2,
            100.0 * avg(d.is_pass::int) filter (where d.test = 3) pass3,
            (select avg(r.ng) from v_result r where r.session = $1 and r.term = $2 and (d.aliran_label is null or r.aliran_label = d.aliran_label)) pspm
     from v_diag d where d.session = $1 and d.term = $2
     group by grouping sets ((d.aliran_label), ()) order by d.aliran_label nulls last`, [session, term]);
  if (!rows.length) return null;
  const pct = (v: string | null) => (v === null ? "—" : `${fmt.n0(v)}%`);
  const mk = (v: string | null) => (v === null ? "—" : `${Number(v).toFixed(1)}%`);
  // Diagnostik 3 joins the chain once its marks exist
  const has3 = rows.some((r) => r.m3 !== null);
  const steps = has3 ? "D1 → D2 → D3" : "D1 → D2";
  const chain = (vals: (string | null)[], f: (v: string | null) => string) => vals.map((v, i) => i === vals.length - 1 ? <b key={i}>{f(v)}</b> : <span key={i}>{f(v)} → </span>);
  return (
    <Card className={className} title={`Diagnostik ${term === 1 ? "Sem I / III" : "Sem II / IV"}`}
      hint={`Min markah dan peratus lulus (C ke atas): ${steps}, dengan min NG PSPM.`}
      action={<Link href={`/diagnostic?session=${encodeURIComponent(session)}&t=${term}`} className="btn-ghost no-print py-1 text-xs">Butiran<Go /></Link>}>
      <div className="overflow-x-auto">
        <table className="tbl text-sm">
          <thead><tr><th>Program</th><th className="num">Pelajar</th><th className="num">Markah {steps}</th><th className="num">Lulus {steps}</th><th className="num">NG PSPM</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label ?? "all"} className={r.label ? "" : "font-semibold"}>
                <td>{r.label ? SHORT[r.label] ?? r.label : "Semua"}</td><td className="num">{r.n}</td>
                <td className="num whitespace-nowrap">{chain(has3 ? [r.m1, r.m2, r.m3] : [r.m1, r.m2], mk)}</td>
                <td className="num whitespace-nowrap">{chain(has3 ? [r.pass1, r.pass2, r.pass3] : [r.pass1, r.pass2], pct)}</td>
                <td className="num text-muted">{fmt.n2(r.pspm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
