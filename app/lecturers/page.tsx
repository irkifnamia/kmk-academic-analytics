import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, currentSession, staffScope, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";

export const dynamic = "force-dynamic";
const BANDS = ["A*", "A", "B", "C", "D"];
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
const sign = (v: unknown) => (v === null || v === undefined ? "—" : `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(2)}`);
type Search = { session?: string; t?: string; unit?: string };

export default async function LecturersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (user.role === "lecturer") redirect(`/lecturers/${user.code}`);
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const sessions = (await q<{ code: string }>(`select code from academic_session order by code desc`)).map((r) => r.code);
  const hasT2 = (await q<{ n: number }>(`select count(*)::int n from result where session = $1 and exam = 'PSPM2'`, [session]))[0].n > 0;
  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const scope = staffScope(user, "st", 4);
  const units = (await q<{ code: string }>(
    `select distinct st.unit code from staff st where st.unit is not null and ${scope.sql.replaceAll("$4", "$1")} order by 1`,
    scope.params)).map((r) => r.code);
  const unit = units.includes(sp.unit ?? "") ? sp.unit! : "";

  const unitRows = await q<{ unit: string; lecturers: number; n: number; ng: string; pct_etr: string; score: string; beza: string }>(
    `with ${LECTURER_RESULTS_CTE}
     select st.unit, count(distinct st.id)::int lecturers, count(*)::int n, avg(lr.ng) ng,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) pct_etr, avg(lr.score) score, avg(lr.beza) beza
     from lr join staff st on st.id = lr.staff_id
     where ${scope.sql} and ($3 = '' or st.unit = $3)
     group by st.unit order by st.unit`, [session, term, unit, ...scope.params]);

  const rows = await q<{
    code: string; name: string; unit: string; role: Role; subjects: string; classes: number; n: number;
    ng: string; pct_a: string; pct_etr: string; score: string; beza: string; bands: Record<string, number> | null;
  }>(
    `with ${LECTURER_RESULTS_CTE}
     select st.code, st.name, st.unit, st.role, string_agg(distinct lr.subject, ', ') subjects,
            count(distinct lr.class)::int classes, count(*)::int n, avg(lr.ng) ng,
            100.0 * avg((lr.grade = 'A')::int) pct_a,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) pct_etr,
            avg(lr.score) score, avg(lr.beza) beza,
            (select jsonb_object_agg(band, c) from (select band, count(*) c from lr x where x.staff_id = st.id and band is not null group by band) b) bands
     from lr join staff st on st.id = lr.staff_id
     where ${scope.sql} and ($3 = '' or st.unit = $3)
     group by st.id order by avg(lr.beza) desc nulls last`, [session, term, unit, ...scope.params]);

  const qs = (p: Partial<Search>) => new URLSearchParams({ session, t: String(term), unit, ...p } as Record<string, string>).toString();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Analisis pensyarah</h1>
          <p className="mt-1 text-sm text-slate-500">
            {user.role === "ketua_unit" ? `Pensyarah unit ${user.unit}.` : user.role === "ketua_jabatan" ? `Pensyarah dalam jabatan ${user.jabatan}.` : "Semua pensyarah."}
            {" "}Disusun ikut <b>beza</b>: skor pelajar berbanding TOV, ditolak purata subjek yang sama — perbandingan lebih adil daripada NG mentah.
          </p>
        </div>
        <form className="flex flex-wrap gap-2">
          <select name="session" defaultValue={session} className="input w-auto py-1.5">
            {sessions.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select name="t" defaultValue={String(term)} className="input w-auto py-1.5">
            <option value="1">PSPM Sem I / III</option>
            {hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          {units.length > 1 && (
            <select name="unit" defaultValue={unit} className="input w-auto py-1.5">
              <option value="">Semua unit</option>
              {units.map((u) => <option key={u}>{u}</option>)}
            </select>
          )}
          <button className="btn-ghost">Tapis</button>
        </form>
      </div>

      {unitRows.length > 1 && (
        <div className="card overflow-x-auto">
          <h2 className="font-semibold">Mengikut unit</h2>
          <table className="tbl mt-3">
            <thead><tr><th>Unit</th><th className="text-right">Pensyarah</th><th className="text-right">Calon</th><th className="text-right">NG</th>
              <th className="text-right">Capai ETR</th><th className="text-right">Skor vs TOV</th></tr></thead>
            <tbody>
              {unitRows.map((u) => (
                <tr key={u.unit}>
                  <td><Link href={`/lecturers?${qs({ unit: u.unit })}`} className="font-medium text-brand hover:underline">{u.unit}</Link></td>
                  <td className="text-right">{u.lecturers}</td><td className="text-right">{u.n}</td>
                  <td className="text-right">{f2(u.ng)}</td><td className="text-right">{f1(u.pct_etr)}</td>
                  <td className="text-right font-medium">{sign(u.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Pensyarah ({rows.length})</h2>
        <table className="tbl mt-3">
          <thead><tr><th>#</th><th>Pensyarah</th><th>Unit</th><th>Subjek</th><th className="text-right">Kelas</th><th className="text-right">Calon</th>
            <th className="text-right">NG</th><th className="text-right">% A</th><th className="text-right">Capai ETR</th>
            <th className="text-right">Skor vs TOV</th><th className="text-right">Beza</th><th>Band A*/A/B/C/D</th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const nb = Object.values(r.bands ?? {}).reduce((a, b) => a + b, 0) || 1;
              const b = Number(r.beza);
              return (
                <tr key={r.code}>
                  <td className="text-slate-400">{i + 1}</td>
                  <td>
                    <Link href={`/lecturers/${r.code}?${qs({})}`} className="text-brand hover:underline">
                      <span className="font-mono font-medium">{r.code}</span> · {r.name}
                    </Link>
                    {r.role !== "lecturer" && <span className="ml-1 rounded bg-slate-100 px-1 text-xs text-slate-500">{ROLE_LABEL[r.role]}</span>}
                  </td>
                  <td className="text-xs text-slate-500">{r.unit}</td>
                  <td className="text-xs">{r.subjects}</td>
                  <td className="text-right">{r.classes}</td><td className="text-right">{r.n}</td>
                  <td className="text-right">{f2(r.ng)}</td><td className="text-right">{f1(r.pct_a)}</td>
                  <td className="text-right">{f1(r.pct_etr)}</td><td className="text-right">{sign(r.score)}</td>
                  <td className={`text-right font-medium ${b >= 0.05 ? "text-green-700" : b <= -0.05 ? "text-red-600" : ""}`}>{sign(r.beza)}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{BANDS.map((x) => Math.round((100 * (r.bands?.[x] ?? 0)) / nb)).join(" / ")}%</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={12} className="text-slate-400">Tiada data untuk pilihan ini.</td></tr>}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-400">Beza = purata (skor pelajar − purata skor subjek & program yang sama). Hijau ≥ +0.05, merah ≤ −0.05.</p>
      </div>
    </div>
  );
}
