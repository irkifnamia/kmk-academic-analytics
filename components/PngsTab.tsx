import Link from "next/link";
import { listHref, type ListFilter } from "@/lib/links";
import { SISTEM, jur } from "@/lib/awards";
import { Stat, Card, Go, fmt } from "@/components/ui";
import { Histogram } from "@/components/charts";
import { PngsRange } from "@/components/PngsRange";
import { atLeast } from "@/lib/pngs";
import { PNGS_RISK as RISK, type PngsTabData } from "@/lib/pngsTab";

/**
 * The PNGS tab, the same on the PSPM and Kecemerlangan pages: PNGS 4.00 and PNGS 3.50 ke atas cards, Analisis PNGS,
 * Taburan PNGS and Mengikut aliran. Each page loads the figures with its own filters (lib/pngsTab.ts).
 * list: the student list filter for the cards and Analisis PNGS; binHref / aliranHref: links for the histogram bars and aliran rows.
 */
export function PngsTab({ data, pngsSem, sem, list, binHref, aliranHref }: {
  data: PngsTabData; pngsSem: string; sem: string; list: ListFilter;
  binHref: (bin: number) => string; aliranHref: (aliran: string, below?: number) => string;
}) {
  const { rows, bins, binTotal, byAliran } = data;
  const p4 = atLeast(rows, 4), p35 = atLeast(rows, 3.5);
  return (
    <>
      <div className="grid items-start gap-6 lg:grid-cols-[15rem_1fr]">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <Stat label="PNGS 4.00" value={p4.n} sub={`${fmt.pct(p4.pct)} daripada ${p4.total} pelajar · ${pngsSem}`} href={p4.n ? listHref({ ...list, pmin: "4.00" }) : undefined} />
          <Stat label="PNGS 3.50 ke atas" value={p35.n} sub={`${fmt.pct(p35.pct)} daripada ${p35.total} pelajar · ${pngsSem}`} href={p35.n ? listHref({ ...list, pmin: "3.50" }) : undefined} />
        </div>
        <Card title="Analisis PNGS" hint={`PNGS ${pngsSem}. Seret dua pemegang (atau pilih julat cepat, atau taip nilai) untuk memilih julat PNGS; kedua-dua hujung dikira, jadi 3.50–4.00 termasuk 4.00. Bar biru = pelajar dalam julat. Tekan bilangan untuk senarai pelajar.`}>
          {rows.length ? <PngsRange rows={rows} list={list} /> : <p className="hint">Tiada PNGS untuk pilihan ini.</p>}
        </Card>
      </div>
      <Card className="mt-6" title="Taburan PNGS" hint={`PNGS ${pngsSem}, ${binTotal} pelajar. Merah = di bawah ${RISK.toFixed(2)}. Tekan bar untuk senarai pelajar.`}>
        <Histogram bins={bins} hrefs={bins.map((_, i) => binHref(i))} />
      </Card>
      <Card className="mt-6" title="Mengikut aliran" hint={`PNGS dan PNGK setiap aliran. ${sem}. Tekan bilangan pelajar untuk senarai.`}>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Aliran</th><th>Sistem</th><th className="num">Pelajar</th><th className="num">PNGS I/III</th><th className="num">PNGS II/IV</th>
              <th className="num">PNGK</th><th className="num">% 4.00</th><th className="num">PNGS &lt; {RISK.toFixed(2)}</th><th className="num">L / P</th></tr></thead>
            <tbody>{byAliran.map((a) => (
              <tr key={a.aliran}>
                <td><span className="font-semibold text-navy-900">{a.aliran}</span> <span className="text-xs text-muted">{jur(a.jurusan)}</span></td>
                <td className="whitespace-nowrap text-muted">{SISTEM[a.label]}</td>
                <td className="num"><Link href={aliranHref(a.aliran)} className="font-semibold text-navy-700 hover:underline">{a.n}</Link><Go /></td>
                <td className="num">{fmt.n2(a.p1)}</td><td className="num">{fmt.n2(a.p2)}</td>
                <td className="num font-semibold">{fmt.n2(a.pngk)}</td><td className="num">{fmt.n1(a.pct4)}</td>
                <td className={`num ${a.risk ? "neg font-semibold" : "text-muted"}`}>{a.risk ? <Link href={aliranHref(a.aliran, RISK)} className="hover:underline">{a.risk}</Link> : 0}</td>
                <td className="num text-xs text-muted">{fmt.n2(a.pl)} / {fmt.n2(a.pp)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
