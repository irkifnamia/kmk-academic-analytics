import { GRADES } from "./palette";

/** One student result taught by the lecturer (selected term). */
export type SlipRow = {
  subject: string; paper: string | null; unit: string | null; class: string; aliran_label: string;
  tov_grade: string | null; etr_grade: string | null; grade: string | null;
  tov_ng: string | null; etr_ng: string | null; ng: string | null;
};
export type Band = { min_score: number; code: string; label: string };
export type Scale = { grade: string; ng: number };

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const avg = (xs: (string | null)[]) => {
  const v = xs.filter((x): x is string => x !== null).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const f2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));

/**
 * "Slip Pencapaian PdP Pensyarah", rebuilt from the data: for each subject, grade counts per tutorial
 * class for TOV, Sasaran (ETR = TOV + 1 grade) and Pencapaian (PSPM), each with its mean NG (PNG),
 * then the overall means with their grade interpretation and the lonjakan band.
 */
export function PdpSlip({ rows, bands, scale, semester }: { rows: SlipRow[]; bands: Band[]; scale: Scale[]; semester: string }) {
  const bySubject = [...new Set(rows.map((r) => r.subject))];
  // Interpretation of a mean NG = the highest grade whose NG does not exceed it (1.94 → C-, 3.93 → A-)
  const interp = (v: number | null) => (v === null ? "—" : [...scale].sort((a, b) => b.ng - a.ng).find((s) => v + 1e-9 >= s.ng)?.grade ?? "F");
  const band = (v: number | null) => (v === null ? null : [...bands].sort((a, b) => b.min_score - a.min_score).find((b) => v + 1e-9 >= b.min_score) ?? null);

  return (
    <div className="space-y-8 print:space-y-6">
      {bySubject.map((sub) => {
        const rs = rows.filter((r) => r.subject === sub);
        const groups = [...new Map(rs.map((r) => [`${r.class}|${r.aliran_label}`, { class: r.class, aliran: r.aliran_label }])).values()]
          .sort((a, b) => a.class.localeCompare(b.class) || a.aliran.localeCompare(b.aliran));
        const showAliran = new Set(groups.map((g) => g.aliran)).size > 1;
        const paper = rs.find((r) => r.paper)?.paper ?? sub;
        const unit = rs.find((r) => r.unit)?.unit ?? "";
        const sections: { title: string; g: keyof SlipRow; ng: keyof SlipRow }[] = [
          { title: "TOV", g: "tov_grade", ng: "tov_ng" },
          { title: "SASARAN", g: "etr_grade", ng: "etr_ng" },
          { title: "PENCAPAIAN", g: "grade", ng: "ng" },
        ];
        // Official slip lists A … F. On phones, grades nobody has in any of the three tables are hidden to save width.
        const used = GRADES;
        const present = new Set(rs.flatMap((r) => [r.tov_grade, r.etr_grade, r.grade]).filter(Boolean) as string[]);
        const lo = Math.min(...[...present].map((g) => GRADES.indexOf(g))), hi = Math.max(...[...present].map((g) => GRADES.indexOf(g)));
        const col = (g: string) => (GRADES.indexOf(g) < lo || GRADES.indexOf(g) > hi ? "hidden sm:table-cell print:table-cell" : "");
        const mTov = avg(rs.map((r) => r.tov_ng)), mEtr = avg(rs.map((r) => r.etr_ng)), mAct = avg(rs.map((r) => r.ng));
        const withTov = rs.filter((r) => r.tov_ng !== null && r.ng !== null);
        const lonjak = avg(withTov.map((r) => r.ng)) !== null && avg(withTov.map((r) => r.tov_ng)) !== null
          ? avg(withTov.map((r) => r.ng))! - avg(withTov.map((r) => r.tov_ng))! : null;
        const b = band(lonjak);

        return (
          <div key={sub} className="break-inside-avoid">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="font-semibold text-navy-900">{paper} {unit}</p>
              <p className="text-xs text-muted">{semester} · {rs.length} calon</p>
            </div>

            <div className="space-y-4">
              {sections.map((s) => (
                <div key={s.title}>
                  <p className="mb-1 text-xs font-bold text-navy-900">{s.title}</p>
                  <div className="-mx-1 overflow-x-auto px-1">
                    <table className="slip w-full text-center text-xs tabular-nums">
                      <thead>
                        <tr><th className="hidden w-8 sm:table-cell print:table-cell">No</th><th className="text-left">Tutoran</th>{used.map((g) => <th key={g} className={col(g)}>{g}</th>)}<th>PNG</th></tr>
                      </thead>
                      <tbody>
                        {groups.map((gr, i) => {
                          const mine = rs.filter((r) => r.class === gr.class && r.aliran_label === gr.aliran);
                          const png = avg(mine.map((r) => r[s.ng] as string | null));
                          return (
                            <tr key={gr.class + gr.aliran}>
                              <td className="hidden sm:table-cell print:table-cell">{i + 1}</td>
                              <td className="whitespace-nowrap text-left font-medium">{gr.class}{showAliran && <span className="block font-normal text-muted sm:ml-1 sm:inline print:ml-1 print:inline">{SHORT[gr.aliran] ?? gr.aliran}</span>}</td>
                              {used.map((g) => {
                                const n = mine.filter((r) => r[s.g] === g).length;
                                return <td key={g} className={`${col(g)} ${n ? "font-semibold text-navy-900" : "text-muted/60"}`}>{n}</td>;
                              })}
                              <td className="font-semibold">{f2(png)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="slip w-full text-center text-xs">
                <thead>
                  <tr><th rowSpan={2} className="text-left">Min<span className="hidden sm:inline print:inline"> keseluruhan</span></th><th>TOV</th><th>Sasaran</th><th><span className="sm:hidden print:hidden">Capai</span><span className="hidden sm:inline print:inline">Pencapaian</span></th><th><span className="sm:hidden print:hidden">Lonjak</span><span className="hidden sm:inline print:inline">Lonjakan</span></th></tr>
                  <tr className="text-[10px]"><th>Min PNG</th><th>Min PNG</th><th>Min PNG</th><th>Band</th></tr>
                </thead>
                <tbody>
                  <tr className="text-sm font-bold text-navy-900 tabular-nums">
                    <td className="text-left text-xs font-normal text-muted">Nilai</td>
                    <td>{f2(mTov)}</td><td>{f2(mEtr)}</td><td>{f2(mAct)}</td>
                    <td>{b?.code ?? "—"} <span className="block text-xs font-normal text-muted sm:inline print:inline">({lonjak === null ? "—" : `${lonjak >= 0 ? "+" : "−"}${Math.abs(lonjak).toFixed(2)}`})</span></td>
                  </tr>
                  <tr className="font-semibold">
                    <td className="text-left text-xs font-normal text-muted">Interpretasi</td>
                    <td>{interp(mTov)}</td><td>{interp(mEtr)}</td><td>{interp(mAct)}</td>
                    <td className={b && b.min_score >= 0.33 ? "text-navy-700" : b && b.min_score < 0 ? "text-kred-700" : ""}>{b?.label ?? "—"}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
