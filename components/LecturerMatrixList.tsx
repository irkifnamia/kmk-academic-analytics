"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui";
import { GradeMatrix, type MatrixCell, type MatrixPick } from "@/components/GradeMatrix";
import { StudentResults, etrOk, type StudentRow } from "@/components/StudentResults";

/**
 * Prestasi saya / profil pensyarah: the TOV × PSPM matrices and the student list below them.
 * Tapping a number in the matrix of the semester being viewed filters the list to those students, here in the page;
 * a number in the other semester's matrix opens that semester with the same filter. The PDF download is unchanged:
 * the matrix prints as before (no highlight) and the list is not printed.
 */
export function LecturerMatrixList({ mx, axis, rows, session, term }: {
  mx: MatrixCell[][]; axis: string[]; rows: StudentRow[]; session: string; term: 1 | 2;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const fromUrl = (): MatrixPick | null => {
    const g = sp.get("mg");
    return g && Number(sp.get("mt") ?? term) === term ? { tov: sp.get("mtov") || null, grade: g } : null;
  };
  const [pick, setPick] = useState<MatrixPick | null>(fromUrl);
  const list = useRef<HTMLDivElement>(null);
  // A filter in the link (e.g. from the other semester's matrix): apply it and go to the list
  const key = sp.toString();
  useEffect(() => {
    const f = fromUrl();
    if (!f) return;
    setPick(f);
    const id = setTimeout(() => list.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const gOf = (r: StudentRow) => (term === 1 ? r.g1 : r.g2);
  const shown = useMemo(() => (pick ? rows.filter((r) => (r.tov ?? null) === pick.tov && gOf(r) === pick.grade) : rows), [pick, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (t: number) => (p: MatrixPick) => {
    if (t === term) {
      const same = pick && pick.tov === p.tov && pick.grade === p.grade;
      setPick(same ? null : p);
      if (!same) requestAnimationFrame(() => list.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    // Other semester: open it with this filter
    const q = new URLSearchParams(sp.toString());
    q.set("t", String(t)); q.set("mt", String(t)); q.set("mg", p.grade);
    if (p.tov) q.set("mtov", p.tov); else q.delete("mtov");
    router.push(`?${q.toString()}`, { scroll: false });
  };
  const termName = (t: number) => (t === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV");
  const label = pick ? `TOV ${pick.tov ?? "tiada"} → PSPM ${pick.grade}` : "";

  return (
    <>
      <Card id="matriks" className="mt-6 print:mt-4" title="Matriks gred TOV vs PSPM"
        hint={<>Bilangan pelajar mengikut gred TOV (baris, di kiri) dan gred PSPM sebenar (lajur, di atas). Kiri pepenjuru = lebih baik daripada TOV.<span className="no-print"> Tekan nombor untuk melihat pelajarnya dalam senarai di bawah.</span></>}>
        <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2 print:gap-4">
          {mx.map((cells, i) => <GradeMatrix key={i} title={termName(i + 1)} cells={cells} axis={axis} onPick={choose(i + 1)} picked={i + 1 === term ? pick : null} />)}
        </div>
      </Card>

      <div ref={list} className="scroll-mt-16">
        <Card id="keputusan" className="mt-6 no-print" title={`Keputusan pelajar (${pick ? `${shown.length} daripada ${rows.length}` : rows.length})`}
          hint={`Min = min NG PSPM yang ada. TOV, sasaran dan lonjakan bagi ${termName(term)}. ${shown.filter((r) => etrOk(r, term) === false).length} pelajar belum capai sasaran.`}
          action={pick ? (
            <button type="button" onClick={() => setPick(null)} className="btn-ghost inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-50">
              <span aria-hidden>✕</span> Papar semua
            </button>
          ) : undefined}>
          {pick && (
            <p className="mb-3 inline-flex items-center gap-2 rounded-lg bg-kgold/20 px-3 py-1.5 text-sm text-navy-900">
              Ditapis: <b>{label}</b>
              <button type="button" onClick={() => setPick(null)} className="text-xs font-semibold text-navy-700 underline underline-offset-2">Papar semua</button>
            </p>
          )}
          <StudentResults rows={shown} session={session} term={term} />
        </Card>
      </div>
    </>
  );
}
