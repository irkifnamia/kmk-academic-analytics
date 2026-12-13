import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser, currentSession, seesStaff } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { unitChoices, unitSubjects, loadStudents, parseStudentFilter, GRADE_GROUPS, GAB, ST_LABEL, gabValueLabel } from "@/lib/unit";
import { pick, named } from "@/lib/multi";
import { PNGS_BINS } from "@/lib/students";
import { Restricted, PrintHeader, fmt } from "@/components/ui";
import { PrintButton } from "@/components/charts";
import AutoPrint from "@/app/kecemerlangan/cetak/AutoPrint";

export const dynamic = "force-dynamic";
export const metadata = { title: "Senarai pelajar · Unit" };

const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Printable (save as PDF) student list of the Unit page, with the same filters. */
export default async function UnitPrint({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!seesStaff(user)) redirect("/");   // Akses Pelajar: no lecturer or unit pages
  const sp = await searchParams;
  const units = await unitChoices(user);
  if (!units.length) return <Restricted title="Halaman unit" back={{ href: "/", label: "Ringkasan" }}>Tiada akses.</Restricted>;
  const unit = units.includes(sp.u ?? "") ? sp.u! : user.unit && units.includes(user.unit) ? user.unit : units[0];
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const subs = await unitSubjects(unit);
  const scope = {
    session, term, unit,
    sis: pick(sp.sis, SISTEM_ORDER), sub: pick(sp.sub, subs), jur: pick(sp.jur, JURUSAN_ORDER),
  };
  const f = parseStudentFilter(sp);
  const { rows } = await loadStudents(scope, f, user);

  const g = (v: string) => GRADE_GROUPS[v]?.label ?? (v === "tiada" ? "Tiada TOV" : v);
  const bits = [
    `Sesi ${session}`, term === 1 ? "Sem I / III" : "Sem II / IV",
    scope.sub ? named(scope.sub) : "Semua subjek", named(scope.sis, (x) => SISTEM[x]) || null, named(scope.jur, jur) || null,
    f.kelas ? `Kelas ${named(f.kelas)}` : null, f.tov ? `TOV ${named(f.tov, g)}` : null, f.pspm ? `PSPM ${named(f.pspm, g)}` : null,
    f.st ? named(f.st, (x) => ST_LABEL[x]) : null, f.band ? `Band ${named(f.band)}` : null,
    f.pngs ? `PNGS ${named(f.pngs, (i) => PNGS_BINS[Number(i)].label)}` : null,
    f.pngk ? `PNGK ${named(f.pngk, (i) => PNGS_BINS[Number(i)].label)}` : null,
    f.gt ? `Gabungan TOV ${named(f.gt, gabValueLabel)}` : null,
    f.gp ? `Gabungan PSPM ${named(f.gp, gabValueLabel)}` : null,
    f.d1min || f.d1max ? `D1 ${f.d1min || "0"}–${f.d1max || "100"}%` : null,
    f.d2min || f.d2max ? `D2 ${f.d2min || "0"}–${f.d2max || "100"}%` : null,
    f.d3min || f.d3max ? `D3 ${f.d3min || "0"}–${f.d3max || "100"}%` : null,
    `${rows.length} baris`,
  ].filter(Boolean).join(" · ");
  // Diagnostik 3 column only when some row has a D3 mark
  const hasD3 = rows.some((r) => r.d3mark !== null);
  const back = `/unit?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][])}#pelajar`;
  const head = `Senarai pelajar · Unit ${title(unit)}`;
  const gab = (g: keyof typeof GAB | null, combo: string | null) => (!g ? "—" : g === "lain" ? combo || "—" : (g === "4a" ? GAB[g] : combo || GAB[g]));
  const mk = (gr: string | null, m: string | null) => (gr ? `${gr}${m === null ? "" : ` (${fmt.n0(m)})`}` : "—");

  return (
    <div className="text-[11px]">
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } }`}</style>
      <AutoPrint />
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <Link href={back} className="text-sm font-medium text-navy-700 hover:underline">‹ Kembali ke Unit</Link>
        <PrintButton label="Simpan PDF" />
      </div>
      <PrintHeader title={head} sub={bits} />
      <h1 className="no-print mb-1 text-xl font-bold text-navy-900">{head}</h1>
      <p className="no-print mb-4 text-sm text-muted">{bits}</p>
      <table className="slip w-full">
        <thead><tr>
          <th>Bil</th><th>Nama / No. matrik</th><th>Kelas</th><th>Subjek</th><th>Jurusan</th><th>TOV</th><th>Sasaran</th>
          <th>D1 (%)</th><th>D2 (%)</th>{hasD3 && <th>D3 (%)</th>}<th>PSPM</th><th>Lonjakan</th><th>Band</th><th>Gab. TOV</th><th>Gab. PSPM</th><th>PNGS</th><th>PNGK</th>
        </tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.matric + r.subject} className="break-inside-avoid">
            <td className="text-center">{i + 1}</td>
            <td><b>{r.student_name}</b><br /><span className="text-muted">{r.matric}</span></td>
            <td className="text-center">{r.class}</td>
            <td className="whitespace-nowrap text-center">{r.subject} {SISTEM[r.aliran_label]}</td>
            <td className="text-center">{jur(r.jurusan)}</td>
            <td className="text-center">{r.tov_grade ?? "Tiada"}</td><td className="text-center">{r.etr_grade ?? "—"}</td>
            <td className="whitespace-nowrap text-center">{mk(r.d1, r.d1mark)}</td><td className="whitespace-nowrap text-center">{mk(r.d2, r.d2mark)}</td>{hasD3 && <td className="whitespace-nowrap text-center">{mk(r.d3, r.d3mark)}</td>}
            <td className="text-center font-bold">{r.pspm ?? "—"}</td>
            <td className="text-center">{r.pspm ? fmt.sign(r.score) : "—"}</td><td className="text-center">{r.band ?? "—"}</td>
            <td className="whitespace-nowrap text-center">{gab(r.gab_tov, r.combo_tov)}</td>
            <td className="whitespace-nowrap text-center">{gab(r.gab_pspm, r.combo_pspm)}</td>
            <td className="text-center">{fmt.n2(r.pngs)}</td><td className="text-center">{fmt.n2(r.pngk)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
