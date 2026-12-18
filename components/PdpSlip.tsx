import { GRADES } from "./palette";

/** One student result taught by the lecturer (selected term). */
export type SlipRow = {
  subject: string; paper: string | null; unit: string | null; class: string; aliran_label: string;
  tov_grade: string | null; etr_grade: string | null; grade: string | null;
  tov_ng: string | null; etr_ng: string | null; ng: string | null;
  /** Expected TOV source (slip perancangan only): SPM, Diagnostik 1 or PSPM I / III */
  tov_src?: string | null;
};
export type Band = { min_score: number; code: string; label: string };
export type Scale = { grade: string; ng: number };

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const avg = (xs: (string | null)[]) => {
  const v = xs.filter((x): x is string => x !== null).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const f2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));

const SECTIONS = [
  { title: "TOV", g: "tov_grade", ng: "tov_ng" },
  { title: "SASARAN", g: "etr_grade", ng: "etr_ng" },
  { title: "PENCAPAIAN", g: "grade", ng: "ng" },
] as const;

type Group = { class: string; aliran: string; label: string };
/** Min PNG and interpretasi for one set of students (SES, SDS or all of them). */
export type MinPart = {
  key: "SES" | "SDS" | "KESELURUHAN"; n: number;
  mTov: number | null; mEtr: number | null; mAct: number | null; lonjak: number | null;
  iTov: string; iEtr: string; iAct: string; band: Band | null;
};
export type SlipData = {
  subject: string; paper: string; unit: string; n: number; semesters: number[];
  /** Students with no TOV yet (not counted in TOV or SASARAN), and where their TOV should come from */
  noTov: number; noTovSrc: string[];
  /** "Sistem Dua Semester", "Sistem Empat Semester" or "Sistem Dua & Empat Semester" */
  sistem: string;
  groups: Group[];
  /** per section: rows of { counts per grade, png } in group order */
  tables: { title: string; rows: { counts: Record<string, number>; png: number | null }[] }[];
  max: number; lo: number; hi: number;
  mTov: number | null; mEtr: number | null; mAct: number | null; lonjak: number | null;
  iTov: string; iEtr: string; iAct: string; band: Band | null;
  /** Interpretasi tables in slip order: SES, SDS, KESELURUHAN. A subject with one sistem only has just KESELURUHAN. */
  parts: MinPart[];
};

/** Everything the slip shows, per subject. SES 3|4 classes sit in semester term + 2. */
export function buildSlips(rows: SlipRow[], bands: Band[], scale: Scale[], term: number): SlipData[] {
  // Interpretation of a mean NG = the highest grade whose NG does not exceed it (1.94 → C-, 3.93 → A-)
  const byNg = [...scale].sort((a, b) => b.ng - a.ng);
  const interp = (v: number | null) => (v === null ? "—" : byNg.find((s) => v + 1e-9 >= s.ng)?.grade ?? "F");
  const byMin = [...bands].sort((a, b) => b.min_score - a.min_score);
  const bandOf = (v: number | null) => (v === null ? null : byMin.find((b) => v + 1e-9 >= b.min_score) ?? null);

  return [...new Set(rows.map((r) => r.subject))].map((subject) => {
    const rs = rows.filter((r) => r.subject === subject);
    const raw = [...new Map(rs.map((r) => [`${r.class}|${r.aliran_label}`, { class: r.class, aliran: r.aliran_label }])).values()]
      .sort((a, b) => a.class.localeCompare(b.class) || a.aliran.localeCompare(b.aliran));
    const mixed = new Set(raw.map((g) => g.aliran)).size > 1;
    const groups = raw.map((g) => ({ ...g, label: mixed ? `${g.class} ${SHORT[g.aliran] ?? g.aliran}` : g.class }));
    const tables = SECTIONS.map((s) => ({
      title: s.title,
      rows: groups.map((gr) => {
        const mine = rs.filter((r) => r.class === gr.class && r.aliran_label === gr.aliran);
        const counts = Object.fromEntries(GRADES.map((g) => [g, mine.filter((r) => r[s.g] === g).length]));
        return { counts, png: avg(mine.map((r) => r[s.ng])) };
      }),
    }));
    const all = tables.flatMap((t) => t.rows.flatMap((r) => Object.values(r.counts)));
    const present = GRADES.map((g, i) => (tables.some((t) => t.rows.some((r) => r.counts[g])) ? i : -1)).filter((i) => i >= 0);
    // Min PNG, interpretasi and lonjakan of a set of students (lonjakan only over students with both TOV and PSPM)
    const minOf = (key: MinPart["key"], xs: SlipRow[]): MinPart => {
      const withTov = xs.filter((r) => r.tov_ng !== null && r.ng !== null);
      const a = avg(withTov.map((r) => r.ng)), t = avg(withTov.map((r) => r.tov_ng));
      const lonjak = a !== null && t !== null ? a - t : null;
      const mTov = avg(xs.map((r) => r.tov_ng)), mEtr = avg(xs.map((r) => r.etr_ng)), mAct = avg(xs.map((r) => r.ng));
      return { key, n: xs.length, mTov, mEtr, mAct, lonjak, iTov: interp(mTov), iEtr: interp(mEtr), iAct: interp(mAct), band: bandOf(lonjak) };
    };
    const ses = rs.filter((r) => r.aliran_label.startsWith("SES")), sds = rs.filter((r) => r.aliran_label.startsWith("SDS"));
    const whole = minOf("KESELURUHAN", rs);
    const parts = ses.length && sds.length ? [minOf("SES", ses), minOf("SDS", sds), whole] : [whole];
    const { mTov, mEtr, mAct, lonjak } = whole;
    return {
      subject, paper: rs.find((r) => r.paper)?.paper ?? subject, unit: rs.find((r) => r.unit)?.unit ?? "", n: rs.length,
      noTov: rs.filter((r) => r.tov_grade === null).length,
      noTovSrc: [...new Set(rs.filter((r) => r.tov_grade === null && r.tov_src).map((r) => r.tov_src!))],
      semesters: [...new Set(groups.map((g) => (g.aliran === "SES-3|4" ? term + 2 : term)))].sort(),
      sistem: (() => {
        const sds = groups.some((g) => g.aliran.startsWith("SDS")), ses = groups.some((g) => g.aliran.startsWith("SES"));
        return sds && ses ? "Sistem Dua & Empat Semester" : ses ? "Sistem Empat Semester" : "Sistem Dua Semester";
      })(),
      groups, tables, max: Math.max(1, ...all), lo: Math.min(...present), hi: Math.max(...present),
      mTov, mEtr, mAct, lonjak, iTov: whole.iTov, iEtr: whole.iEtr, iAct: whole.iAct, band: whole.band, parts,
    };
  });
}

/** Density shading: navy, stronger as the count approaches the largest count in the subject's three tables. */
function heat(n: number, max: number): React.CSSProperties | undefined {
  if (!n) return undefined;
  const a = 0.1 + 0.75 * (n / max);
  return { background: `rgba(43, 54, 145, ${a.toFixed(3)})`, color: a > 0.5 ? "#fff" : "#141a4d" };
}

/** In-profile version: shaded cells, compact on phones (unused grade columns and "No" hidden). */
export function PdpSlip({ slips, semester }: { slips: SlipData[]; semester: string }) {
  return (
    <div className="space-y-8 print:space-y-6">
      {slips.map((d) => {
        const col = (i: number) => (i < d.lo || i > d.hi ? "hidden sm:table-cell print:table-cell" : "");
        return (
          <div key={d.subject} className="break-inside-avoid">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="font-semibold text-navy-900">{d.paper} {d.unit}</p>
              <p className="text-xs text-muted">{semester} · {d.n} pelajar</p>
            </div>
            <div className="space-y-4">
              {d.tables.map((t) => (
                <div key={t.title}>
                  <p className="mb-1 text-xs font-bold text-navy-900">{t.title}</p>
                  <table className="slip w-full text-center text-xs tabular-nums">
                    <thead>
                      <tr><th className="hidden w-8 sm:table-cell print:table-cell">No</th><th className="text-left">Tutoran</th>
                        {GRADES.map((g, i) => <th key={g} className={col(i)}>{g}</th>)}<th>PNG</th></tr>
                    </thead>
                    <tbody>
                      {d.groups.map((gr, gi) => {
                        const r = t.rows[gi];
                        return (
                          <tr key={gr.label}>
                            <td className="hidden sm:table-cell print:table-cell">{gi + 1}</td>
                            <td className="whitespace-nowrap text-left font-medium">{gr.class}
                              {gr.label !== gr.class && <span className="block font-normal text-muted sm:ml-1 sm:inline print:ml-1 print:inline">{SHORT[gr.aliran] ?? gr.aliran}</span>}</td>
                            {GRADES.map((g, i) => (
                              <td key={g} className={`${col(i)} ${r.counts[g] ? "font-semibold" : "text-muted/50"}`} style={heat(r.counts[g], d.max)}>{r.counts[g]}</td>
                            ))}
                            <td className="font-semibold">{f2(r.png)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-3">
              {d.parts.map((m) => (
                <table key={m.key} className="slip w-full text-center text-xs">
                  <thead>
                    <tr><th rowSpan={2} className="text-left">Min{m.key === "KESELURUHAN" ? <span className="hidden sm:inline print:inline"> keseluruhan</span> : ` ${m.key}`}
                      {d.parts.length > 1 && <span className="block text-[10px] font-normal text-muted">{m.n} pelajar</span>}</th><th>TOV</th><th>Sasaran</th>
                      <th><span className="sm:hidden print:hidden">Capai</span><span className="hidden sm:inline print:inline">Pencapaian</span></th>
                      <th><span className="sm:hidden print:hidden">Lonjak</span><span className="hidden sm:inline print:inline">Lonjakan</span></th></tr>
                    <tr className="text-[10px]"><th>Min PNG</th><th>Min PNG</th><th>Min PNG</th><th>Band</th></tr>
                  </thead>
                  <tbody>
                    <tr className="text-sm font-bold text-navy-900 tabular-nums">
                      <td className="text-left text-xs font-normal text-muted">Nilai</td>
                      <td>{f2(m.mTov)}</td><td>{f2(m.mEtr)}</td><td>{f2(m.mAct)}</td>
                      <td>{m.band?.code ?? "—"} <span className="block text-xs font-normal text-muted sm:inline print:inline">({m.lonjak === null ? "—" : `${m.lonjak >= 0 ? "+" : "−"}${Math.abs(m.lonjak).toFixed(2)}`})</span></td>
                    </tr>
                    <tr className="font-semibold">
                      <td className="text-left text-xs font-normal text-muted">Interpretasi</td>
                      <td>{m.iTov}</td><td>{m.iEtr}</td><td>{m.iAct}</td>
                      <td className={m.band && m.band.min_score >= 0.33 ? "text-navy-700" : m.band && m.band.min_score < 0 ? "text-kred-700" : ""}>{m.band?.label ?? "—"}</td>
                    </tr>
                  </tbody>
                </table>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Official KMK slip layout: black ruled tables, one subject per printed page.
 * "pencapaian" = TOV, Sasaran, Pencapaian + Lonjakan. "perancangan" = the planning slip: TOV and Sasaran only.
 */
export function OfficialSlip({ d, name, session, kind = "pencapaian" }: { d: SlipData; name: string; session: string; kind?: "pencapaian" | "perancangan" }) {
  const plan = kind === "perancangan";
  const src = d.noTovSrc.length ? ` (sumber TOV: ${d.noTovSrc.join(", ")}${d.noTovSrc.includes("SPM") ? "; keputusan SPM pelajar belum dimuat naik" : ""})` : "";
  // A planning slip with no TOV at all would show empty TOV and SASARAN tables: say why instead (not printed)
  if (plan && d.noTov === d.n)
    return (
      <div className="no-print mx-auto max-w-[190mm] rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
        <p className="font-semibold">{name} · {d.paper}: slip perancangan belum boleh dijana</p>
        <p className="mt-1">Belum ada TOV bagi semua {d.n} pelajar{src}. Slip ini akan dipaparkan sebaik sahaja TOV ada.</p>
      </div>
    );
  return (
    <article className={`official-slip mx-auto max-w-[190mm] bg-white px-6 py-8 text-black sm:px-10 print:max-w-none print:p-0 ${d.groups.length > 4 || d.parts.length > 1 ? "slip-dense" : ""}`}>
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" width={64} height={64} loading="eager" className="mx-auto h-16 w-16" />
        <p className="mt-2 text-xl tracking-wide">KOLEJ MATRIKULASI KEDAH</p>
        <p className="text-[10px] tracking-wide">KEMENTERIAN PENDIDIKAN MALAYSIA</p>
        <h1 className="mt-2 text-2xl font-extrabold">SLIP {plan ? "PERANCANGAN" : "PENCAPAIAN"} PdP PENSYARAH</h1>
      </div>

      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
        <dt className="text-right">Nama :</dt><dd className="font-bold">{name}</dd>
        <dt className="text-right">Kod Subjek :</dt><dd>{d.paper} {d.unit}</dd>
        <dt className="text-right">Sistem :</dt><dd>{d.sistem}</dd>
        <dt className="text-right">Semester :</dt>
        <dd className="flex gap-16"><span>{d.semesters.join(" / ")}</span><span>Sesi: <span className="ml-3">{session}</span></span></dd>
      </dl>

      {d.tables.filter((t) => !plan || t.title !== "PENCAPAIAN").map((t) => (
        <section key={t.title} className="mt-6">
          <p className="text-sm font-bold">{t.title}</p>
          <table className="official w-full table-fixed text-center text-sm tabular-nums">
            <colgroup><col className="w-[6%]" /><col className="w-[17%]" />{GRADES.map((g) => <col key={g} />)}<col className="w-[8%]" /></colgroup>
            <thead><tr><th className="w-10">No</th><th>TUTORAN</th>{GRADES.map((g) => <th key={g}>{g}</th>)}<th>PNG</th></tr></thead>
            <tbody>
              {d.groups.map((gr, gi) => (
                <tr key={gr.label}>
                  <td>{gi + 1}</td><td className="whitespace-nowrap">{gr.label.replace(/ SES \d\|\d$/, " SES")}</td>
                  {GRADES.map((g) => <td key={g}>{t.rows[gi].counts[g]}</td>)}
                  <td>{f2(t.rows[gi].png)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {d.noTov > 0 && (
        <p className="mt-3 text-xs">Nota: {d.noTov} daripada {d.n} pelajar belum ada TOV{src} dan tidak dikira dalam TOV dan SASARAN{plan ? "" : " serta lonjakan"}.</p>
      )}

      {/* Interpretasi: SES, SDS and KESELURUHAN when the subject has both sistem, else KESELURUHAN only */}
      <div className="slip-min mt-8 space-y-3">
        {d.parts.map((m) => {
          const label = `MIN ${m.key}`;
          return plan ? (
            <table key={m.key} className="official w-full text-center text-sm">
              <tbody>
                <tr><td rowSpan={3} className="w-[34%]">{label}{d.parts.length > 1 && <span className="block text-xs">({m.n} pelajar)</span>}</td><td>TOV</td><td>SASARAN</td></tr>
                <tr className="font-bold"><td>MIN PNG</td><td>MIN PNG</td></tr>
                <tr className="font-bold"><td>{f2(m.mTov)}</td><td>{f2(m.mEtr)}</td></tr>
                <tr><td>INTERPRETASI</td><td className="font-bold">{m.iTov}</td><td className="font-bold">{m.iEtr}</td></tr>
              </tbody>
            </table>
          ) : (
            <table key={m.key} className="official w-full text-center text-sm">
              <tbody>
                <tr><td rowSpan={3} className="w-[22%]">{label}{d.parts.length > 1 && <span className="block text-xs">({m.n} pelajar)</span>}</td><td>TOV</td><td>SASARAN</td><td>PENCAPAIAN</td><td>LONJAKAN</td></tr>
                <tr className="font-bold"><td>MIN PNG</td><td>MIN PNG</td><td>MIN PNG</td><td>Gred</td></tr>
                <tr className="font-bold"><td>{f2(m.mTov)}</td><td>{f2(m.mEtr)}</td><td>{f2(m.mAct)}</td><td>{m.band?.code ?? "—"}</td></tr>
                <tr><td>INTERPRETASI</td><td className="font-bold">{m.iTov}</td><td className="font-bold">{m.iEtr}</td><td className="font-bold">{m.iAct}</td><td className="font-bold">{m.band?.label ?? "—"}</td></tr>
              </tbody>
            </table>
          );
        })}
      </div>
    </article>
  );
}
