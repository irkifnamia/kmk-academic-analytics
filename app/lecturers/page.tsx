import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, currentSession, staffScope, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";
import { PageHeader, Card, Stat, Filters, Empty, fmt } from "@/components/ui";
import { DivergingBars, BandSpread } from "@/components/charts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pensyarah" };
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

  const bandTotals: Record<string, number> = {};
  for (const r of rows) for (const [b, n] of Object.entries(r.bands ?? {})) bandTotals[b] = (bandTotals[b] ?? 0) + n;
  const up = rows.filter((r) => Number(r.beza) >= 0.05).length, down = rows.filter((r) => Number(r.beza) <= -0.05).length;

  return (
    <>
      <PageHeader title="Analisis pensyarah"
        sub={<>{user.role === "ketua_unit" ? `Pensyarah unit ${user.unit}. ` : user.role === "ketua_jabatan" ? `Pensyarah dalam jabatan ${user.jabatan}. ` : "Semua pensyarah. "}
          Disusun ikut <b>beza</b>: nilai tambah pelajar (skor vs TOV) berbanding purata subjek dan program yang sama. Klik nama untuk profil dan PDF.</>}>
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          {units.length > 1 && (
            <select name="unit" defaultValue={unit} className="input">
              <option value="">Semua unit</option>{units.map((u) => <option key={u}>{u}</option>)}
            </select>
          )}
        </Filters>
      </PageHeader>

      {!rows.length ? <Empty>Tiada data untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Pensyarah" value={rows.length} sub={unit || (units.length > 1 ? `${units.length} unit` : units[0])} />
            <Stat label="Atas purata" value={up} sub="beza ≥ +0.05" />
            <Stat label="Bawah purata" value={down} sub="beza ≤ −0.05" tone={down ? "neg" : undefined} />
            <Stat label="Calon" value={rows.reduce((a, r) => a + r.n, 0)} sub="gred subjek dianalisis" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card title="Beza setiap pensyarah" hint="Biru = di atas purata subjek, merah = di bawah.">
              <DivergingBars rows={rows.map((r) => ({ label: `${r.code} ${r.subjects.split(",")[0]}`, value: Number(r.beza ?? 0) }))} />
            </Card>
            <div className="grid content-start gap-6">
              {unitRows.length > 1 && (
                <Card title="Mengikut unit">
                  <div className="-mx-5 divide-y divide-line">
                    {unitRows.map((u) => (
                      <Link key={u.unit} href={`/lecturers?${qs({ unit: u.unit })}`} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-2.5 text-sm hover:bg-navy-50">
                        <span><span className="font-semibold text-navy-900">{u.unit}</span> <span className="text-xs text-muted">{u.lecturers} pensyarah</span></span>
                        <span className="text-xs tabular-nums text-muted">ETR {fmt.n0(u.pct_etr)}%</span>
                        <span className="w-14 text-right font-semibold tabular-nums">{fmt.sign(u.score)}</span>
                      </Link>
                    ))}
                  </div>
                </Card>
              )}
              <Card title="Band pencapaian pelajar">
                <BandSpread rows={[{ label: unit || "Semua", counts: bandTotals }]} />
              </Card>
            </div>
          </div>

          <Card className="mt-6" title={`Senarai pensyarah (${rows.length})`}>
            <div className="hidden overflow-x-auto md:block">
              <table className="tbl">
                <thead><tr><th>#</th><th>Pensyarah</th><th>Unit</th><th>Subjek</th><th className="num">Kelas</th><th className="num">Calon</th>
                  <th className="num">NG</th><th className="num">% A</th><th className="num">ETR</th><th className="num">Skor vs TOV</th><th className="num">Beza</th></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={r.code}>
                    <td className="text-muted">{i + 1}</td>
                    <td>
                      <Link href={`/lecturers/${r.code}?${qs({})}`} className="font-medium text-navy-700 hover:underline">{r.code} · {r.name}</Link>
                      {r.role !== "lecturer" && <span className="chip ml-2 bg-navy-50 text-navy-700">{ROLE_LABEL[r.role]}</span>}
                    </td>
                    <td className="text-xs text-muted">{r.unit}</td><td className="text-xs">{r.subjects}</td>
                    <td className="num">{r.classes}</td><td className="num">{r.n}</td><td className="num">{fmt.n2(r.ng)}</td>
                    <td className="num">{fmt.n1(r.pct_a)}</td><td className="num">{fmt.n0(r.pct_etr)}%</td>
                    <td className="num">{fmt.sign(r.score)}</td><td className={`num ${fmt.tone(r.beza)}`}>{fmt.sign(r.beza)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="-mx-5 divide-y divide-line md:hidden">
              {rows.map((r, i) => (
                <Link key={r.code} href={`/lecturers/${r.code}?${qs({})}`} className="flex items-center gap-3 px-5 py-3 active:bg-navy-50">
                  <span className="w-6 text-xs text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-navy-900">{r.name}</p>
                    <p className="text-xs text-muted">{r.code} · {r.subjects} · {r.classes} kelas · ETR {fmt.n0(r.pct_etr)}%</p>
                  </div>
                  <p className={`text-lg font-bold tabular-nums ${fmt.tone(r.beza)}`}>{fmt.sign(r.beza)}</p>
                </Link>
              ))}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
