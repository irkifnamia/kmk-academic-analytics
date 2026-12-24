import Link from "next/link";
import { requireUser, pageSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM } from "@/lib/awards";
import { loadPupils, applyFilter, parseFilter, unitChoices, effectiveUnits, sistemName, seenResults, namedList, namedNear, gabLabel, BASIS_LABEL, basisGrade, basisMark } from "@/lib/excellence";
import { Restricted, PrintHeader, fmt } from "@/components/ui";
import { named } from "@/lib/multi";
import { PrintButton } from "@/components/charts";
import AutoPrint from "./AutoPrint";

export const dynamic = "force-dynamic";
export const metadata = { title: "Senarai pelajar · Kecemerlangan" };

/** Printable (save as PDF) list for JK Kecemerlangan: same filters as the page, with lecturer names. */
export default async function ExcellencePrint({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!canBoard(user, "kecemerlangan")) return <Restricted title="Kecemerlangan" back={{ href: "/", label: "Ringkasan" }}>Tiada akses.</Restricted>;
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const f = parseFilter(sp);
  const { list, nearShown } = applyFilter(await loadPupils(session, term), f, await (async () => { const v = await boardUnits(user, "kecemerlangan"); return effectiveUnits(v, f, await unitChoices(v)); })());
  const near = sp.list === "near";
  // Only the results this user may see by name (same rule as the page)
  const seen = await seenResults(session, term, user);
  const items = near ? namedNear(nearShown, seen) : namedList(list, f, seen).rows.map((p) => ({ p, miss: undefined }));
  const back = `/kecemerlangan?${new URLSearchParams(Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "list")) as Record<string, string>)}`;
  const title = near ? `Near miss (${BASIS_LABEL[f.basis]}): 3A + 1 bukan A${f.nmsub ? ` · ${f.nmsub}` : ""}` : f.combo ? `Pelajar ${f.combo}` : "Senarai pelajar";
  // A diagnostik basis adds its own column (grade and mark) between TOV and PSPM
  const diag = f.basis === "d1" || f.basis === "d2" || f.basis === "d3";
  const sub = [`Sesi ${session}`, term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV", f.sis ? named(f.sis, (x) => SISTEM[x]) : "Semua sistem", f.cls ? named(f.cls) : null, `${items.length} pelajar`].filter(Boolean).join(" · ");

  return (
    <div className="text-[11px]">
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } }`}</style>
      <AutoPrint />
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <Link href={back} className="text-sm font-medium text-navy-700 hover:underline">‹ Kembali ke Kecemerlangan</Link>
        <PrintButton label="Simpan PDF" />
      </div>
      <PrintHeader title={title} sub={sub} />
      <h1 className="no-print mb-1 text-xl font-bold text-navy-900">{title}</h1>
      <p className="no-print mb-4 text-sm text-muted">{sub}</p>
      <table className="slip w-full">
        <thead><tr>
          <th>Bil</th><th>Nama / No. matrik</th><th>Kelas</th><th>Sistem</th><th>Gabungan</th><th>PNGS</th>
          {near && <><th>Subjek bukan A</th><th>TOV</th>{diag && <th>{BASIS_LABEL[f.basis]}</th>}<th>PSPM</th></>}
          <th>Subjek 1</th><th>Subjek 2</th><th>Subjek 3</th><th>Subjek 4</th>
        </tr></thead>
        <tbody>
          {items.map(({ p, miss }, i) => (
            <tr key={p.matric} className="break-inside-avoid">
              <td className="text-center">{i + 1}</td>
              <td><b>{p.name}</b><br /><span className="text-muted">{p.matric}</span></td>
              <td className="text-center">{p.class}</td><td className="text-center">{sistemName(p.aliran_label)}</td>
              <td className="whitespace-nowrap text-center">{gabLabel(p)}</td><td className="text-center">{fmt.n2(p.pngs)}</td>
              {near && miss && <><td className="text-center font-bold">{miss.subject}</td><td className="text-center">{miss.tov}</td>
                {diag && <td className="whitespace-nowrap text-center">{basisGrade(miss, f.basis)}{basisMark(miss, f.basis) !== null && <span className="text-muted"> ({Math.round(Number(basisMark(miss, f.basis)))})</span>}</td>}
                <td className="text-center">{miss.grade}</td></>}
              {p.subjects.map((s) => (
                <td key={s.subject} className={miss?.subject === s.subject ? "bg-kred-50" : ""}>
                  {s.hidden ? <><b>{s.subject}</b> <span className="text-muted">tidak dipaparkan</span></>
                    : <><b>{s.subject} {s.grade}</b> <span className="text-muted">(TOV {s.tov ?? "—"})</span><br />{s.lecNames || "—"}</>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
