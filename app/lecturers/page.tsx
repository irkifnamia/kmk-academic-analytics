import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, pageSession, staffScope, ROLE_LABEL, type Role, seesStaff } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { PageHeader, Card, Stat, Filters, MultiSelect, Empty, fmt, kekalText, KekalCell } from "@/components/ui";
import { pick, picks, anyOf, named } from "@/lib/multi";
import { BenchmarkBars, LonjakanKekal } from "@/components/charts";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import RankTabs from "@/components/RankTabs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pensyarah" };
type Search = { session?: string; t?: string; unit?: string | string[]; sub?: string | string[]; sis?: string | string[]; jur?: string | string[] };

type Bench = { kmk_ng: string | null; bmkpm: string | null; ng_b: string | null; lj_kmk: string | null };

export default async function LecturersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!seesStaff(user)) redirect("/");   // Akses Pelajar: no lecturer or unit pages
  if (user.role === "lecturer") redirect(`/lecturers/${user.code}`);
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const scope = staffScope(user, "st", 4);
  const units = (await q<{ code: string }>(
    `select distinct st.unit code from staff st where st.unit is not null and ${scope.sql.replaceAll("$4", "$1")} order by 1`,
    scope.params)).map((r) => r.code);
  const unit = pick(sp.unit, units);
  // Subjects taught by the lecturers in view (within the chosen units)
  const subjects = (await q<{ subject: string }>(
    `select distinct l.subject from v_lecturer l join staff st on st.id = l.staff_id
     where l.session = $1 and ($2::int = 0 or l.term = $2::int) and ${anyOf("st.unit", "$3")} and ${scope.sql} order by 1`,
    [session, term, unit, ...scope.params])).map((r) => r.subject);
  const sub = pick(sp.sub, subjects);
  // Sistem and jurusan of the students taught (a lecturer teaching several is counted with the chosen students only)
  const groups = await q<{ aliran_label: string; jurusan: string | null }>(
    `select distinct l.aliran_label, l.jurusan from v_lecturer l join staff st on st.id = l.staff_id
     where l.session = $1 and ($2::int = 0 or l.term = $2::int) and ${anyOf("st.unit", "$3")} and ${scope.sql}`,
    [session, term, unit, ...scope.params]);
  const sistems = SISTEM_ORDER.filter((x) => groups.some((g) => g.aliran_label === x));
  const sis = pick(sp.sis, sistems);
  const jurusans = [...JURUSAN_ORDER, ...[...new Set(groups.map((g) => g.jurusan).filter(Boolean) as string[])].filter((j) => !JURUSAN_ORDER.includes(j)).sort()]
    .filter((j) => groups.some((g) => g.jurusan === j && (!sis || picks(sis).includes(g.aliran_label))));
  const jr = pick(sp.jur, jurusans);
  // Lecturer results for this page, narrowed to the chosen subjects, sistem and jurusan (the last three parameters)
  const SUB = `$${4 + scope.params.length}`, SIS = `$${5 + scope.params.length}`, JUR = `$${6 + scope.params.length}`;
  const LR = `lr as (select * from v_lecturer where session = $1 and ($2::int = 0 or term = $2::int) and ${anyOf("subject", SUB)}
              and ${anyOf("aliran_label", SIS)} and ${anyOf("jurusan", JUR)})`;

  const unitRowsP = q<{ unit: string; lecturers: number; n: number; ng: string; pct_etr: string; score: string; beza: string; tova: number; kekal: number } & Bench>(
    `with ${LR}
     select st.unit, count(distinct st.id)::int lecturers, count(*)::int n, avg(lr.ng) ng,
            count(*) filter (where lr.tov_grade = 'A')::int tova, count(*) filter (where lr.tov_grade = 'A' and lr.grade = 'A')::int kekal,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) pct_etr, avg(lr.score) score, avg(lr.beza) beza, avg(km.ng) kmk_ng, avg(bm.ng_bmkpm) bmkpm, avg(lr.ng) filter (where bm.ng_bmkpm is not null) ng_b, avg(lr.subject_mean) lj_kmk
     from lr join staff st on st.id = lr.staff_id
     left join (select session, term, subject, aliran_label, avg(ng) ng from v_result where session = $1 group by 1, 2, 3, 4) km
       on km.session = lr.session and km.term = lr.term and km.subject = lr.subject and km.aliran_label = lr.aliran_label
     left join benchmark bm on bm.session = lr.session and bm.term = lr.term and bm.subject = lr.subject and bm.aliran_label = lr.aliran_label
     where ${scope.sql} and ${anyOf("st.unit", "$3")}
     group by st.unit order by st.unit`, [session, term, unit, ...scope.params, sub, sis, jr]);

  const rowsP = q<{
    code: string; name: string; unit: string; role: Role; subjects: string; classes: number; n: number;
    ng: string; pct_a: string; pct_etr: string; score: string; beza: string; bands: Record<string, number> | null; tova: number; kekal: number;
  } & Bench>(
    `with ${LR}
     select st.code, st.name, st.unit, st.role, string_agg(distinct lr.subject, ', ') subjects,
            count(distinct lr.class)::int classes, count(*)::int n, avg(lr.ng) ng,
            count(*) filter (where lr.tov_grade = 'A')::int tova, count(*) filter (where lr.tov_grade = 'A' and lr.grade = 'A')::int kekal,
            100.0 * avg((lr.grade = 'A')::int) pct_a,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) pct_etr,
            avg(lr.score) score, avg(lr.beza) beza, avg(km.ng) kmk_ng, avg(bm.ng_bmkpm) bmkpm, avg(lr.ng) filter (where bm.ng_bmkpm is not null) ng_b, avg(lr.subject_mean) lj_kmk,
            (select jsonb_object_agg(band, c) from (select band, count(*) c from lr x where x.staff_id = st.id and band is not null group by band) b) bands
     from lr join staff st on st.id = lr.staff_id
     left join (select session, term, subject, aliran_label, avg(ng) ng from v_result where session = $1 group by 1, 2, 3, 4) km
       on km.session = lr.session and km.term = lr.term and km.subject = lr.subject and km.aliran_label = lr.aliran_label
     left join benchmark bm on bm.session = lr.session and bm.term = lr.term and bm.subject = lr.subject and bm.aliran_label = lr.aliran_label
     where ${scope.sql} and ${anyOf("st.unit", "$3")}
     group by st.id order by avg(lr.beza) desc nulls last`, [session, term, unit, ...scope.params, sub, sis, jr]);

  const subRowsP = q<{ subject: string; unit: string | null; lecturers: number; n: number; ng: string; score: string } & Bench>(
    `with ${LR}
     select lr.subject, min(st.unit) unit, count(distinct st.id)::int lecturers, count(*)::int n, avg(lr.ng) ng, avg(lr.score) score,
            avg(km.ng) kmk_ng, avg(bm.ng_bmkpm) bmkpm, avg(lr.ng) filter (where bm.ng_bmkpm is not null) ng_b, avg(lr.subject_mean) lj_kmk
     from lr join staff st on st.id = lr.staff_id
     left join (select session, term, subject, aliran_label, avg(ng) ng from v_result where session = $1 group by 1, 2, 3, 4) km
       on km.session = lr.session and km.term = lr.term and km.subject = lr.subject and km.aliran_label = lr.aliran_label
     left join benchmark bm on bm.session = lr.session and bm.term = lr.term and bm.subject = lr.subject and bm.aliran_label = lr.aliran_label
     where ${scope.sql} and ${anyOf("st.unit", "$3")}
     group by lr.subject order by min(st.unit), lr.subject`, [session, term, unit, ...scope.params, sub, sis, jr]);

  const kmkP = q<{ pct_kekal: string | null }>(
    `select 100.0 * avg((grade = 'A')::int) filter (where tov_grade = 'A') pct_kekal from v_result where session = $1 and term = $2 and ${anyOf("subject", "$3")}
     and ${anyOf("aliran_label", "$4")} and ${anyOf("jurusan", "$5")}`, [session, term, sub, sis, jr]);
  const [unitRows, subRows, rows, [kmk]] = await Promise.all([unitRowsP, subRowsP, rowsP, kmkP]);
  const tovaAll = rows.reduce((a, r) => a + r.tova, 0), kekalAll = rows.reduce((a, r) => a + r.kekal, 0);
  const qs = (p: Partial<Search>) => new URLSearchParams(Object.entries({ session, t: String(term), unit, sub, sis, jur: jr, ...p } as Record<string, string>).filter(([, v]) => v)).toString();

  const up = rows.filter((r) => fmt.dir(r.beza) === "pos").length, down = rows.filter((r) => fmt.dir(r.beza) === "neg").length;

  return (
    <>
      <PageHeader title="Analisis pensyarah"
        sub={<>{user.role === "ketua_unit" ? `Pensyarah unit ${user.unit}. ` : user.role === "ketua_jabatan" ? `Pensyarah dalam jabatan ${user.jabatan}. ` : "Semua pensyarah. "}
          Disusun ikut <b>beza lonjakan</b>: lonjakan pelajar (NG PSPM − NG TOV) berbanding lonjakan min KMK bagi subjek dan program yang sama. Klik nama untuk profil dan PDF.</>}>
        <Filters>
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          {units.length > 1 && (
            <MultiSelect name="unit" value={unit} all="Semua unit" label="Unit" options={units.map((u) => ({ value: u, label: u }))} />
          )}
          {subjects.length > 1 && (
            <MultiSelect name="sub" value={sub} all="Semua subjek" label="Subjek" options={subjects.map((x) => ({ value: x, label: x }))} />
          )}
          {sistems.length > 1 && (
            <MultiSelect name="sis" value={sis} all="Semua sistem" label="Sistem" options={sistems.map((x) => ({ value: x, label: SISTEM[x] ?? x }))} />
          )}
          {jurusans.length > 1 && (
            <MultiSelect name="jur" value={jr} all="Semua jurusan" label="Jurusan" options={jurusans.map((j) => ({ value: j, label: jur(j) }))} />
          )}
        </Filters>
      </PageHeader>

      {!rows.length ? <Empty>Tiada data untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Pensyarah" value={rows.length} sub={named(unit) || (units.length > 1 ? `${units.length} unit` : units[0])} />
            <Stat label="Atas min" value={up} sub="beza lonjakan melebihi +0.05" />
            <Stat label="Bawah min" value={down} sub="beza lonjakan kurang daripada −0.05" tone={down ? "neg" : undefined} />
            <Stat label="Pelajar" value={rows.reduce((a, r) => a + r.n, 0)} sub="gred subjek dianalisis" />
            <Stat className="col-span-2 lg:col-span-1" label="Kekal A" value={kekalText(kekalAll, tovaAll)} sub={`${kekalAll} / ${tovaAll} gred TOV A · KMK ${fmt.pct(kmk?.pct_kekal)}`} />
          </div>

          {(() => {
            // Three views of the same two charts, picked by tab: by unit (when more than one unit is in view), by subject, by lecturer
            const many = unitRows.length > 1;
            const views = [
              ...(many ? [{ id: "unit", label: "Unit", whom: "unit", note: " Unit mengajar semua pelajar subjeknya, jadi bandingan KMK hampir sifar.",
                items: unitRows.map((u) => ({ ...u, label: u.unit, sub: `${u.lecturers} pensyarah` })) }] : []),
              { id: "subjek", label: "Subjek", whom: "subjek", note: " Setiap subjek diajar oleh semua pensyarahnya, jadi bandingan KMK hampir sifar; bandingan BMKPM lebih bermakna.",
                items: subRows.map((x) => ({ ...x, label: `${x.subject}${x.unit ? ` · ${x.unit}` : ""}`, sub: `${x.lecturers} pensyarah` })) },
              { id: "pensyarah", label: "Pensyarah", whom: "pensyarah", note: "",
                items: rows.map((r) => ({ ...r, label: `${r.code} · ${r.subjects.split(", ").join("/")}`, sub: r.name })) },
            ];
            const num = (v: string | null) => (v === null ? null : Number(v));
            const dif = (a: string | null, b: string | null) => (a === null || b === null ? null : Number(a) - Number(b));
            const charts = (v: (typeof views)[number]) => {
              const items = v.items;
              const total = items.reduce((t, x) => t + x.n, 0);
              const wavg = (f: (x: typeof items[number]) => number | null) => {
                const xs = items.map((x) => ({ v: f(x), n: x.n })).filter((x): x is { v: number; n: number } => x.v !== null);
                const m = xs.reduce((t, x) => t + x.n, 0);
                return m ? xs.reduce((t, x) => t + x.v * x.n, 0) / m : null;
              };
              const all = {
                kmk: wavg((x) => dif(x.ng, x.kmk_ng)), bmkpm: wavg((x) => dif(x.ng_b, x.bmkpm)),
                kelas: wavg((x) => num(x.score)), ljk: wavg((x) => num(x.lj_kmk)),
              };
              const lw = v.id === "pensyarah" ? 132 : v.id === "subjek" ? 200 : 160;
              // A long list (every lecturer) scrolls inside the card; the PDF prints it in full
              const box = items.length > 14 ? "max-h-[40rem] overflow-y-auto pr-1 print:max-h-none print:overflow-visible" : "";
              return (
                <div className="grid gap-6 lg:grid-cols-2">
                  <Card title="Prestasi min" hint={`Min NG PSPM setiap ${v.whom} tolak min NG subjek dan program yang sama.${v.note}`}>
                    <div className={box}><BenchmarkBars labelWidth={lw} rows={[
                      ...items.map((x) => ({
                        label: x.label, kmk: dif(x.ng, x.kmk_ng), bmkpm: dif(x.ng_b, x.bmkpm),
                        detail: [x.sub, `${x.n} pelajar · NG ${fmt.n2(x.ng)}`, `Min KMK ${fmt.n2(x.kmk_ng)} → ${fmt.sign(dif(x.ng, x.kmk_ng))}`,
                          x.bmkpm === null ? "Tiada data BMKPM" : `Min BMKPM ${fmt.n2(x.bmkpm)} → ${fmt.sign(dif(x.ng_b, x.bmkpm))}`],
                      })),
                      ...(items.length > 1 ? [{ label: "Keseluruhan", strong: true, kmk: all.kmk, bmkpm: all.bmkpm,
                        detail: [`${total} pelajar`, `vs min KMK ${fmt.sign(all.kmk)}`, `vs min BMKPM ${fmt.sign(all.bmkpm)}`] }] : []),
                    ]} /></div>
                  </Card>
                  <Card title="Prestasi lonjakan" hint={`Lonjakan = min (NG PSPM − NG TOV). Setiap ${v.whom} berbanding lonjakan semua pelajar KMK bagi subjek dan program yang sama.`}>
                    <div className={box}><BenchmarkBars labelWidth={lw} series={[{ key: "kelas", name: `Lonjakan ${v.whom}`, color: "#3b47b0" }, { key: "kmk", name: "Lonjakan KMK", color: "#9aa0bb" }]}
                      rows={[
                        ...items.map((x) => ({
                          label: x.label, kelas: num(x.score), kmk: num(x.lj_kmk),
                          detail: [x.sub, `${x.n} pelajar`, `Lonjakan ${fmt.sign(x.score)}`, `Lonjakan KMK ${fmt.sign(x.lj_kmk)}`, `Beza lonjakan ${fmt.sign(dif(x.score, x.lj_kmk))}`],
                        })),
                        ...(items.length > 1 ? [{ label: "Keseluruhan", strong: true, kelas: all.kelas, kmk: all.ljk,
                          detail: [`${total} pelajar`, `Lonjakan ${fmt.sign(all.kelas)}`, `Lonjakan KMK ${fmt.sign(all.ljk)}`] }] : []),
                      ]} /></div>
                  </Card>
                </div>
              );
            };
            const initial = many && picks(unit).length !== 1 ? "unit" : "pensyarah";
            return (
              <section className="mt-6">
                <RankTabs cols={views.length === 3 ? 3 : 2} printPrefix="Prestasi mengikut" initial={initial}
                  panels={views.map((v) => ({ id: v.id, label: v.label, content: charts(v) }))} />
              </section>
            );
          })()}

          {(() => {
            const pts = rows.filter((r) => r.tova >= 5 && r.beza !== null).map((r) => ({
              key: r.code, label: `${r.code} · ${r.name}`, sub: `${r.subjects} · ${r.kekal}/${r.tova} kekal A`, x: Number(r.beza), y: (100 * r.kekal) / r.tova,
            }));
            return pts.length > 1 && (
              <Card className="mt-6" title="Lonjakan dan Kekal A"
                hint="Setiap titik ialah seorang pensyarah (sekurang-kurangnya 5 pelajar TOV A). Lonjakan rendah tidak semestinya lemah jika Kekal A tinggi.">
                <LonjakanKekal points={pts} xRef={0} yRef={kmk?.pct_kekal == null ? null : Number(kmk.pct_kekal)}
                  xLabel="Beza lonjakan (berbanding KMK, subjek dan program sama)" refNote="Garis putus = KMK" />
              </Card>
            );
          })()}

          {unitRows.length > 1 && (
            <Card className="mt-6" title="Mengikut unit" hint="Tekan unit untuk lihat pensyarahnya.">
              <div className="-mx-5 divide-y divide-line">
                {unitRows.map((u) => (
                  <Link key={u.unit} href={`/lecturers?${qs({ unit: u.unit })}`} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-2.5 text-sm hover:bg-navy-50">
                    <span><span className="font-semibold text-navy-900">{u.unit}</span> <span className="text-xs text-muted">{u.lecturers} pensyarah</span></span>
                    <span className="text-right text-xs tabular-nums text-muted">capai sasaran {fmt.n0(u.pct_etr)}%<br />kekal A {kekalText(u.kekal, u.tova)}</span>
                    <span className="w-14 text-right font-semibold tabular-nums">{fmt.sign(u.score)}</span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          <Card className="mt-6" title={`Senarai pensyarah (${rows.length})`}>
            <div className="hidden overflow-x-auto md:block">
              <table className="tbl">
                <thead><tr><th>#</th><th>Pensyarah</th><th>Unit</th><th>Subjek</th><th className="num">Kelas</th><th className="num">Pelajar</th>
                  <th className="num">NG</th><th className="num">% A</th><th className="num">Capai sasaran</th><th className="num">Lonjakan</th><th className="num">Beza lonjakan</th><th className="num">Kekal A</th></tr></thead>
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
                    <td className="num"><KekalCell kekal={r.kekal} tova={r.tova} /></td>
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
                    <p className="text-xs text-muted">{r.code} · {r.subjects} · {r.classes} kelas · capai sasaran {fmt.n0(r.pct_etr)}% · kekal A {kekalText(r.kekal, r.tova)}</p>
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
