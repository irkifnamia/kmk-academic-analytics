import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { studentScope } from "@/lib/students";

export const dynamic = "force-dynamic";
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const sign = (v: unknown) => (v === null || v === undefined ? "—" : `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(2)}`);

export default async function StudentProfile({
  params, searchParams,
}: { params: Promise<{ matric: string }>; searchParams: Promise<{ session?: string }> }) {
  const user = await requireUser();
  const { matric } = await params;
  const session = (await searchParams).session ?? (await currentSession()) ?? "";

  const scope = studentScope(user, 3);
  const [s] = await q<{ matric: string; name: string; gender: string | null; aliran: string; jurusan: string; label: string; class1: string; class2: string | null }>(
    `select s.matric, s.name, s.gender, e.aliran, a.jurusan, a.label, e.class class1,
            (select class from enrolment x where x.session = e.session and x.term = 2 and x.matric = e.matric) class2
     from student s join enrolment e on e.matric = s.matric and e.session = $1 and e.term = 1
     join aliran a on a.code = e.aliran
     where s.matric = $2 and ${scope.sql}`, [session, decodeURIComponent(matric), ...scope.params]);
  if (!s) notFound();

  const terms = await q<{ term: number; pngs: string; pngk: string; catatan1: string | null; catatan2: string | null }>(
    `select term, pngs, pngk, catatan1, catatan2 from student_term where session = $1 and matric = $2 order by term`, [session, s.matric]);

  const subjects = await q<{
    subject: string; unit: string | null; spm_subject: string | null; spm_grade: string | null; tov: string | null; etr: string | null;
    g1: string | null; g2: string | null; s1: string | null; s2: string | null; b1: string | null; b2: string | null;
  }>(
    `select v.subject, max(v.unit) unit, max(t.spm_subject) spm_subject, max(t.spm_grade) spm_grade,
            max(v.tov_grade) tov, max(v.etr_grade) etr,
            max(v.grade) filter (where v.term = 1) g1, max(v.grade) filter (where v.term = 2) g2,
            max(v.score) filter (where v.term = 1) s1, max(v.score) filter (where v.term = 2) s2,
            max(v.band) filter (where v.term = 1) b1, max(v.band) filter (where v.term = 2) b2
     from v_result v left join v_tov t on t.matric = v.matric and t.subject = v.subject
     where v.session = $1 and v.matric = $2 group by v.subject order by v.subject`, [session, s.matric]);

  return (
    <div className="space-y-6">
      <Link href={`/students?session=${encodeURIComponent(session)}`} className="text-sm text-brand hover:underline">← Analisis pelajar</Link>
      <div className="card">
        <h1 className="text-xl font-semibold">{s.name}</h1>
        <p className="mt-1 text-sm text-slate-500">
          <span className="font-mono">{s.matric}</span> · {s.gender === "L" ? "Lelaki" : s.gender === "P" ? "Perempuan" : "—"} ·
          {" "}{s.aliran} {s.jurusan} ({s.label}) · Kelas {s.class1}{s.class2 && s.class2 !== s.class1 ? ` → ${s.class2}` : ""} · Sesi {session}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {terms.map((t) => (
            <div key={t.term} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">{s.label === "SES-3|4" ? (t.term === 1 ? "Semester III" : "Semester IV") : (t.term === 1 ? "Semester I" : "Semester II")}</p>
              <p className="mt-1"><span className="text-2xl font-semibold text-brand">{f2(t.pngs)}</span> <span className="text-sm text-slate-500">PNGS · PNGK {f2(t.pngk)}</span></p>
              <p className="mt-1 text-xs text-slate-500">{[t.catatan1, t.catatan2].filter(Boolean).join(" · ")}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Keputusan subjek</h2>
        <table className="tbl mt-3">
          <thead><tr><th>Subjek</th><th>SPM (asas TOV)</th><th className="text-center">TOV</th><th className="text-center">ETR</th>
            <th className="text-center">PSPM {s.label === "SES-3|4" ? "III" : "I"}</th><th className="text-right">Skor</th>
            <th className="text-center">PSPM {s.label === "SES-3|4" ? "IV" : "II"}</th><th className="text-right">Skor</th></tr></thead>
          <tbody>
            {subjects.map((r) => (
              <tr key={r.subject}>
                <td className="font-medium">{r.subject} <span className="text-xs text-slate-400">{r.unit}</span></td>
                <td className="text-xs text-slate-500">{r.spm_subject ? `${r.spm_subject}: ${r.spm_grade}` : "tiada"}</td>
                <td className="text-center">{r.tov ?? "—"}</td>
                <td className="text-center text-slate-500">{r.etr ?? "—"}</td>
                <td className="text-center font-medium">{r.g1 ?? "—"}</td>
                <td className="text-right text-xs">{sign(r.s1)} {r.b1 && <span className="text-slate-400">({r.b1})</span>}</td>
                <td className="text-center font-medium">{r.g2 ?? "—"}</td>
                <td className="text-right text-xs">{sign(r.s2)} {r.b2 && <span className="text-slate-400">({r.b2})</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
