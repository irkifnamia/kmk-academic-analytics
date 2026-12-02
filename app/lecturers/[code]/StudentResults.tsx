import Link from "next/link";
import { GRADE_COLOR } from "@/components/palette";

export type StudentRow = {
  matric: string; student_name: string; class: string; aliran_label: string; subject: string;
  spm_subject: string | null; spm_grade: string | null; tov: string | null; etr: string | null;
  tov_ng: string | null; etr_ng: string | null; g1: string | null; g2: string | null; ng1: string | null; ng2: string | null;
};

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const DARK = new Set(["A", "A-", "B+"]);

/** Mean NG of the PSPM results available (one or both semesters). */
export const minNg = (r: StudentRow) => {
  const v = [r.ng1, r.ng2].filter((x): x is string => x !== null).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
/** ETR reached on the latest PSPM? null when there is no TOV/ETR. */
export const etrOk = (r: StudentRow) => {
  const last = r.ng2 ?? r.ng1;
  return r.etr_ng === null || last === null ? null : Number(last) >= Number(r.etr_ng);
};

function G({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return <span className="inline-flex min-w-8 justify-center rounded-md px-1.5 py-0.5 text-xs font-bold"
    style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: DARK.has(g) ? "#fff" : "#1a1f3d" }}>{g}</span>;
}

function Etr({ r }: { r: StudentRow }) {
  const ok = etrOk(r);
  if (ok === null) return <span className="text-xs text-muted">—</span>;
  return ok
    ? <span className="rounded-full bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy-800">Capai</span>
    : <span className="rounded-full bg-kred-50 px-2 py-0.5 text-xs font-semibold text-kred-700">Belum</span>;
}

/** Every student the lecturer teaches: SPM basis, TOV, ETR, PSPM in both semesters, min NG and ETR status. */
export function StudentResults({ rows, session }: { rows: StudentRow[]; session: string }) {
  if (!rows.length) return <p className="text-sm text-muted">Tiada pelajar.</p>;
  const multiSubject = new Set(rows.map((r) => r.subject)).size > 1;
  const sem = (r: StudentRow, t: 1 | 2) => (r.aliran_label === "SES-3|4" ? (t === 1 ? "III" : "IV") : (t === 1 ? "I" : "II"));
  const href = (r: StudentRow) => `/students/${r.matric}?session=${encodeURIComponent(session)}`;
  const n2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));

  return (
    <>
      {/* Desktop and print: full table */}
      <div className="hidden overflow-x-auto md:block print:block">
        <table className="tbl text-sm">
          <thead>
            <tr>
              <th className="w-8">#</th><th>Pelajar</th><th>Kelas</th><th>SPM (asas TOV)</th>
              <th className="text-center">TOV</th><th className="text-center">ETR</th>
              <th className="text-center">PSPM I / III</th><th className="text-center">PSPM II / IV</th>
              <th className="num">Min NG</th><th className="text-center">ETR</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.matric + r.subject} className={etrOk(r) === false ? "bg-kred-50/40" : ""}>
                <td className="text-xs text-muted tabular-nums">{i + 1}</td>
                <td><Link href={href(r)} className="font-medium text-navy-900 hover:underline">{r.student_name}</Link>
                  <span className="block text-xs text-muted">{r.matric}</span></td>
                <td className="whitespace-nowrap text-xs">{r.class} · {SHORT[r.aliran_label] ?? r.aliran_label}{multiSubject && <span className="block text-muted">{r.subject}</span>}</td>
                <td className="text-xs text-muted">{r.spm_subject ? `${r.spm_subject}: ${r.spm_grade}` : "tiada"}</td>
                <td className="text-center"><G g={r.tov} /></td>
                <td className="text-center text-xs font-semibold text-muted">{r.etr ?? "—"}</td>
                <td className="text-center"><G g={r.g1} /></td>
                <td className="text-center"><G g={r.g2} /></td>
                <td className="num font-semibold">{n2(minNg(r))}</td>
                <td className="text-center"><Etr r={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: one compact card per student */}
      <div className="-mx-5 divide-y divide-line md:hidden print:hidden">
        {rows.map((r) => (
          <Link key={r.matric + r.subject} href={href(r)} className={`block px-5 py-3 ${etrOk(r) === false ? "bg-kred-50/40" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-medium leading-snug text-navy-900">{r.student_name}</p>
              <Etr r={r} />
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {r.class} · {SHORT[r.aliran_label] ?? r.aliran_label}{multiSubject ? ` · ${r.subject}` : ""} · SPM {r.spm_subject ? `${r.spm_subject} ${r.spm_grade}` : "tiada"}
            </p>
            <div className="mt-2 grid grid-cols-5 gap-1 text-center text-[11px] text-muted">
              <div>TOV<div className="mt-0.5"><G g={r.tov} /></div></div>
              <div>ETR<div className="mt-0.5"><G g={r.etr} /></div></div>
              <div>PSPM {sem(r, 1)}<div className="mt-0.5"><G g={r.g1} /></div></div>
              <div>PSPM {sem(r, 2)}<div className="mt-0.5"><G g={r.g2} /></div></div>
              <div>Min NG<div className="mt-0.5 text-sm font-bold text-navy-900 tabular-nums">{n2(minNg(r))}</div></div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
