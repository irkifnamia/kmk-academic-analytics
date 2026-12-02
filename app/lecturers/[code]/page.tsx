import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, currentSession, staffScope, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";
import { sessionMeta } from "@/lib/meta";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const rowLabel = (c: { class: string; aliran_label: string }) => `${c.class} · ${SHORT[c.aliran_label] ?? c.aliran_label}`.replace(/ /g, "\u00a0"); // no-break spaces: chart labels stay on one line
import { Card, PrintHeader, Stat, Filters, Orbit, Empty, fmt } from "@/components/ui";
import { GradeSpread, DivergingBars, BandSpread, PrintButton } from "@/components/charts";
import { GRADE_COLOR } from "@/components/palette";
import { GradeMatrix, matrixAxis, type MatrixCell } from "@/components/GradeMatrix";
import { PdpSlip, type SlipRow, type Band, type Scale } from "@/components/PdpSlip";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  return { title: `Profil ${decodeURIComponent((await params).code).toUpperCase()}` };
}

export default async function LecturerDetail({
  params, searchParams,
}: { params: Promise<{ code: string }>; searchParams: Promise<{ session?: string; t?: string }> }) {
  const user = await requireUser();
  const code = decodeURIComponent((await params).code).toUpperCase();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const scope = staffScope(user, "st", 2);
  const [me] = await q<{ id: number; code: string; name: string; unit: string | null; role: Role }>(
    `select st.id, st.code, st.name, st.unit, st.role from staff st where st.code = $1 and ${scope.sql}`, [code, ...scope.params]);
  if (!me) notFound();

  const summaryP = q<{ term: number; n: number; classes: number; ng: string; pct_etr: string; score: string; beza: string; rank: number; of: number; subject: string }>(
    `with ${LECTURER_RESULTS_CTE},
     per as (select staff_id, term, subject, count(*) n, count(distinct class) classes, avg(ng) ng,
                    100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr, avg(score) score, avg(beza) beza
             from lr group by staff_id, term, subject),
     ranked as (select *, rank() over (partition by term, subject order by beza desc nulls last) rank,
                       count(*) over (partition by term, subject) "of" from per)
     select term, subject, n::int, classes::int, ng, pct_etr, score, beza, rank::int, "of"::int
     from ranked where staff_id = $3 order by term, subject`, [session, 0, me.id]);

  const classesP = q<{
    class: string; subject: string; aliran_label: string; n: number; ng: string; pct_a: string; pct_etr: string;
    score: string; subject_mean: string; beza: string; grades: Record<string, number>; bands: Record<string, number>;
  }>(
    `with ${LECTURER_RESULTS_CTE},
     me as (select * from lr where staff_id = $3),
     g as (select class, subject, aliran_label, jsonb_object_agg(grade, c) grades
           from (select class, subject, aliran_label, grade, count(*) c from me group by 1, 2, 3, 4) x group by 1, 2, 3),
     b as (select class, subject, aliran_label, jsonb_object_agg(band, c) bands
           from (select class, subject, aliran_label, band, count(*) c from me where band is not null group by 1, 2, 3, 4) x group by 1, 2, 3)
     select me.class, me.subject, me.aliran_label, count(*)::int n, avg(ng) ng, 100.0 * avg((grade = 'A')::int) pct_a,
            100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr,
            avg(score) score, max(subject_mean) subject_mean, avg(beza) beza, max(g.grades::text)::jsonb grades, max(b.bands::text)::jsonb bands
     from me
     left join g on g.class = me.class and g.subject = me.subject and g.aliran_label = me.aliran_label
     left join b on b.class = me.class and b.subject = me.subject and b.aliran_label = me.aliran_label
     group by me.class, me.subject, me.aliran_label order by me.subject, me.class, me.aliran_label`, [session, term, me.id]);

  // Same-unit and college comparison for context
  const cmpP = q<{ unit_beza: string | null; unit_etr: string | null; all_etr: string | null }>(
    `with ${LECTURER_RESULTS_CTE}
     select avg(lr.beza) filter (where st.unit = $3) unit_beza,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where st.unit = $3 and lr.etr_ng is not null) unit_etr,
            100.0 * avg((lr.ng >= lr.etr_ng)::int) filter (where lr.etr_ng is not null) all_etr
     from lr join staff st on st.id = lr.staff_id`, [session, term, me.unit]);

  const slipP = q<SlipRow>(
    `select subject, paper, unit, class, aliran_label, tov_grade, etr_grade, grade, tov_ng, etr_ng, ng
     from v_lecturer where session = $1 and term = $2 and staff_id = $3 order by subject, class`, [session, term, me.id]);
  const bandsP = q<Band>(`select min_score::float8 min_score, code, label from achievement_band`);
  const scaleP = q<Scale>(`select grade, ng::float8 ng from grade_scale`);

  const belowEtrP = q<{ matric: string; student_name: string; class: string; subject: string; tov_grade: string; etr_grade: string; grade: string }>(
    `with ${LECTURER_RESULTS_CTE}
     select matric, student_name, class, subject, tov_grade, etr_grade, grade from lr
     where staff_id = $3 and etr_ng is not null and ng < etr_ng order by class, ng, student_name`, [session, term, me.id]);

  // TOV × PSPM grade matrix for both semesters (all of this lecturer's classes)
  const matrixP = q<{ term: number; tov: string | null; grade: string; n: number }>(
    `with ${LECTURER_RESULTS_CTE}
     select term, tov_grade tov, grade, count(*)::int n from lr
     where staff_id = $3 and grade is not null group by 1, 2, 3`, [session, 0, me.id]);

  const [summary, classes, [cmp], belowEtr, matrix, slip, bands, scale] = await Promise.all([summaryP, classesP, cmpP, belowEtrP, matrixP, slipP, bandsP, scaleP]);
  const mx: MatrixCell[][] = [1, 2].map((t) => matrix.filter((m) => m.term === t));
  const mxAxis = matrixAxis(mx);
  const termName = (t: number) => (t === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV");
  const cur = summary.filter((s) => s.term === term);
  const curN = cur.reduce((a, s) => a + s.n, 0);
  const curBeza = curN ? cur.reduce((a, s) => a + Number(s.beza) * s.n, 0) / curN : null;
  const curEtr = curN ? cur.reduce((a, s) => a + Number(s.pct_etr) * s.n, 0) / curN : null;
  const bandTotals: Record<string, number> = {};
  for (const c of classes) for (const [b, n] of Object.entries(c.bands ?? {})) bandTotals[b] = (bandTotals[b] ?? 0) + n;
  const genAt = new Date().toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "long", timeStyle: "short" });
  const isSelf = user.id === me.id;

  return (
    <>
      <PrintHeader title="PROFIL PENSYARAH" sub={`Sesi ${session} · ${termName(term)} · Dijana ${genAt} oleh ${user.code}`} />

      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        {user.role !== "lecturer" ? <Link href={`/lecturers?session=${encodeURIComponent(session)}&t=${term}`} className="text-sm font-medium text-navy-700 hover:underline">← Analisis pensyarah</Link> : <span />}
        <div className="flex items-center gap-2">
          <Filters>
            <input type="hidden" name="session" value={session} />
            <select name="t" defaultValue={String(term)} className="input">
              <option value="1">{termName(1)}</option>{hasT2 && <option value="2">{termName(2)}</option>}
            </select>
          </Filters>
          <PrintButton />
        </div>
      </div>

      <section className="rounded-2xl bg-navy-900 p-5 text-white sm:p-6 print:bg-white print:p-0 print:text-ink">
        <p className="text-xs text-navy-100/80 print:text-muted">{isSelf ? "Prestasi" : "Profil pensyarah"} · Sesi {session}</p>
        <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-3xl print:text-navy-900">{me.name}</h1>
        <Orbit straight />
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {[me.code, ROLE_LABEL[me.role], me.unit ? `Unit ${me.unit}` : null, termName(term)].filter(Boolean).map((x) => (
            <span key={x} className="chip bg-white/10 text-white print:bg-navy-50 print:text-navy-900">{x}</span>
          ))}
        </div>
      </section>

      {!cur.length ? <div className="mt-6"><Empty>Tiada keputusan bagi kelas pensyarah ini untuk {termName(term)}.</Empty></div> : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4 print:mt-4 print:grid-cols-4">
            <Stat label="Beza vs purata subjek" value={fmt.sign(curBeza)} sub={cmp?.unit_beza != null ? `purata unit ${fmt.sign(cmp.unit_beza)}` : undefined}
              tone={curBeza !== null && curBeza <= -0.05 ? "neg" : undefined} />
            <Stat label="Kedudukan" value={cur.map((s) => `${s.rank}/${s.of}`).join(" · ")} sub={`dalam subjek ${cur.map((s) => s.subject).join(", ")}`} />
            <Stat label="Capai ETR" value={fmt.pct(curEtr)} sub={`unit ${fmt.n0(cmp?.unit_etr)}% · kolej ${fmt.n0(cmp?.all_etr)}%`} />
            <Stat label="Kelas · calon" value={`${cur.reduce((a, s) => a + s.classes, 0)} · ${curN}`} sub={`NG ${fmt.n2(cur.reduce((a, s) => a + Number(s.ng) * s.n, 0) / curN)}`} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2 print:mt-4 print:grid-cols-2 print:gap-4">
            <Card title="Beza setiap kelas" hint="Nilai tambah kelas berbanding purata subjek yang sama">
              <DivergingBars rows={classes.map((c) => ({ label: rowLabel(c), value: Number(c.beza ?? 0) }))} />
            </Card>
            <Card title="Taburan gred setiap kelas" hint="Peratus calon mengikut gred PSPM">
              <GradeSpread rows={classes.map((c) => ({ label: rowLabel(c), total: c.n, counts: c.grades ?? {} }))} />
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.4fr] print:mt-4 print:grid-cols-2 print:gap-4">
            <Card title="Band pencapaian pelajar" hint="Skor = NG PSPM − NG TOV">
              <BandSpread rows={[...classes.map((c) => ({ label: rowLabel(c), counts: c.bands ?? {} })), ...(classes.length > 1 ? [{ label: "Semua", counts: bandTotals, strong: true }] : [])]} />
              {summary.length > cur.length && (
                <div className="mt-4 border-t border-line pt-3 text-sm">
                  <p className="hint mb-2">Semua semester</p>
                  {summary.map((s) => (
                    <p key={`${s.term}${s.subject}`} className="flex justify-between py-0.5">
                      <span className="text-muted">{termName(s.term)} · {s.subject}</span>
                      <span className="tabular-nums"><span className={fmt.tone(s.beza)}>{fmt.sign(s.beza)}</span> <span className="text-muted">· {s.rank}/{s.of}</span></span>
                    </p>
                  ))}
                </div>
              )}
            </Card>
            <Card title="Kelas">
              <div className="-mx-5 divide-y divide-line">
                {classes.map((c) => (
                  <div key={c.class + c.subject} className="px-5 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-semibold text-navy-900">{c.class} · {c.subject} <span className="text-xs font-normal text-muted">{c.aliran_label} · {c.n} calon</span></p>
                      <p className={`font-bold tabular-nums ${fmt.tone(c.beza)}`}>{fmt.sign(c.beza)}</p>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">NG {fmt.n2(c.ng)} · A {fmt.n0(c.pct_a)}% · ETR {fmt.n0(c.pct_etr)}% · skor kelas {fmt.sign(c.score)} · purata subjek {fmt.sign(c.subject_mean)}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="mt-6 print:mt-4 print:break-inside-auto" title="Slip pencapaian PdP"
            hint="Bilangan calon mengikut gred bagi setiap tutoran: TOV, sasaran (ETR = TOV + 1 gred) dan pencapaian PSPM. PNG = purata nilai gred.">
            <PdpSlip rows={slip} bands={bands} scale={scale} semester={termName(term)} />
          </Card>

          <Card className="mt-6 print:mt-4" title="Matriks gred TOV vs PSPM" hint="Bilangan calon mengikut gred TOV (baris) dan gred PSPM sebenar (lajur). Kiri pepenjuru = lebih baik daripada TOV.">
            <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2 print:gap-4">
              {mx.map((cells, i) => <GradeMatrix key={i} title={termName(i + 1)} cells={cells} axis={mxAxis} />)}
            </div>
          </Card>

          <Card className="mt-6 print:mt-4 print:break-inside-auto" title={`Pelajar belum capai ETR (${belowEtr.length})`} hint="Gred PSPM di bawah ETR (TOV + 1 gred). Senarai susulan untuk kelas ini.">
            {!belowEtr.length ? <p className="text-sm text-muted">Semua pelajar mencapai ETR.</p> : (
              <div className="-mx-5 divide-y divide-line">
                {belowEtr.map((s) => (
                  <Link key={s.matric + s.subject} href={`/students/${s.matric}?session=${encodeURIComponent(session)}`}
                    className="grid grid-cols-[1fr_auto] items-center gap-3 px-5 py-2.5 text-sm hover:bg-navy-50">
                    <span className="min-w-0"><span className="block truncate font-medium text-navy-900">{s.student_name}</span>
                      <span className="text-xs text-muted">{s.class} · {s.subject} · TOV {s.tov_grade} · sasaran {s.etr_grade}</span></span>
                    <span className="rounded-md px-2 py-0.5 text-xs font-bold text-white" style={{ background: GRADE_COLOR[s.grade] ?? "#e0242b" }}>{s.grade}</span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
      <p className="print-only mt-6 text-[10px] text-muted">Dokumen sulit untuk kegunaan warga kerja Kolej Matrikulasi Kedah sahaja.</p>
    </>
  );
}
