import { lecturerAwards, awardsFor, hasAward, jur, AWARD_NAME, SISTEM } from "@/lib/awards";
import { AwardBadge } from "@/components/AwardBadge";
import Link from "next/link";
import { GRADES } from "@/components/palette";
import { notFound, redirect } from "next/navigation";
import { requireUser, pageSession, staffScope, ROLE_LABEL, type Role, seesStaff } from "@/lib/session";
import { resultScope } from "@/lib/students";
import { qc as q } from "@/lib/db";
import { listHref } from "@/lib/links";
import { sessionMeta } from "@/lib/meta";
import SessionPick from "@/components/SessionPick";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const rowLabel = (c: { class: string; aliran_label: string }) => `${c.class} · ${SHORT[c.aliran_label] ?? c.aliran_label}`.replace(/ /g, "\u00a0"); // no-break spaces: chart labels stay on one line
import { Card, PrintHeader, Stat, Empty, fmt, Go, Restricted, JumpNav, KekalBars, KekalCell, kekalText } from "@/components/ui";
import { STAFF_SCOPE_TEXT } from "@/lib/scopeText";
import { GradeSpread, BenchmarkBars, PrintButton, ClassJourneys, type ClassJourneySem, type JourneyPoint } from "@/components/charts";
import { lecturerClassJourneys } from "@/lib/journey";
import { matrixAxis, type MatrixCell } from "@/components/GradeMatrix";
import { LecturerMatrixList } from "@/components/LecturerMatrixList";
import { StudentResults, etrOk, type StudentRow } from "@/components/StudentResults";
import { PdpSlip, buildSlips, type SlipRow, type Band, type Scale } from "@/components/PdpSlip";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  return { title: `Profil ${decodeURIComponent((await params).code).toUpperCase()}` };
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" />
    </svg>
  );
}

/** Grade steps from Sasaran, most behind to furthest ahead. Red = below, grey = on target, blues = past it. */
const LEPAS_CATS = [
  { key: "-2", label: "Bawah ≥2 gred", color: "#b4232a" },
  { key: "-1", label: "Bawah 1 gred", color: "#ef8a8a" },
  { key: "0", label: "Tepat sasaran", color: "#c9cddb", light: true },
  { key: "1", label: "Lepas 1 gred", color: "#8f97e0", light: true },
  { key: "2", label: "Lepas 2 gred", color: "#3b47b0" },
  { key: "3", label: "Lepas ≥3 gred", color: "#1b2266" },
];

/** Adds a "Keseluruhan" row (all classes pooled) when there is more than one class. Totals come from the counts. */
function withTotal(rows: { label: string; counts: Record<string, number> }[]) {
  const out = rows.map((r) => ({ ...r, total: Object.values(r.counts).reduce((a, b) => a + Number(b), 0) }));
  if (out.length < 2) return out;
  const counts: Record<string, number> = {};
  for (const r of out) for (const [k, v] of Object.entries(r.counts)) counts[k] = (counts[k] ?? 0) + Number(v);
  return [...out, { label: "Keseluruhan", counts, total: out.reduce((a, r) => a + r.total, 0) }];
}

export default async function LecturerDetail({
  params, searchParams,
}: { params: Promise<{ code: string }>; searchParams: Promise<{ session?: string; t?: string; sys?: string }> }) {
  const user = await requireUser();
  if (!seesStaff(user)) redirect("/");   // Akses Pelajar: no lecturer or unit pages
  const code = decodeURIComponent((await params).code).toUpperCase();
  const sp = await searchParams;
  const session = await pageSession(sp.session);
  const { hasT2, sessions } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const scope = staffScope(user, "st", 2);
  const [me] = await q<{ id: number; code: string; name: string; unit: string | null; role: Role }>(
    `select st.id, st.code, st.name, st.unit, st.role from staff st where st.code = $1 and ${scope.sql}`, [code, ...scope.params]);
  if (!me) {
    const [exists] = await q<{ name: string }>(`select name from staff where code = $1 and active`, [code]);
    if (!exists) notFound();
    return (
      <Restricted title="Profil pensyarah tidak dapat dipaparkan" back={{ href: user.role === "lecturer" ? `/lecturers/${user.code}` : "/lecturers", label: user.role === "lecturer" ? "Lihat profil saya" : "Kembali ke Pensyarah" }}>
        {STAFF_SCOPE_TEXT[user.role]}
      </Restricted>
    );
  }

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
    score: string; subject_mean: string; beza: string; grades: Record<string, number>; lepas: Record<string, number> | null; bmkpm: string | null; kmk_ng: string | null;
    tova: number; kekal: number; kmk_kekal: string | null;
  }>(
    `with ${LECTURER_RESULTS_CTE},
     me as (select * from lr where staff_id = $3),
     g as (select class, subject, aliran_label, jsonb_object_agg(grade, c) grades
           from (select class, subject, aliran_label, grade, count(*) c from me group by 1, 2, 3, 4) x group by 1, 2, 3),
     -- grade steps above (+) or below (-) Sasaran, capped at -2 / +3
     l as (select class, subject, aliran_label, jsonb_object_agg(step, c) lepas
           from (select me.class, me.subject, me.aliran_label, greatest(-2, least(3, gp.point - ge.point))::text step, count(*) c
                 from me join grade_scale gp on gp.grade = me.grade join grade_scale ge on ge.grade = me.etr_grade
                 group by 1, 2, 3, 4) x group by 1, 2, 3)
     select me.class, me.subject, me.aliran_label, count(*)::int n, avg(me.ng) ng, 100.0 * avg((me.grade = 'A')::int) pct_a,
            100.0 * avg((me.ng >= me.etr_ng)::int) filter (where me.etr_ng is not null) pct_etr,
            avg(me.score) score, max(me.subject_mean) subject_mean, avg(me.beza) beza, max(g.grades::text)::jsonb grades, max(l.lepas::text)::jsonb lepas,
            max(bm.ng_bmkpm) bmkpm, max(km.ng) kmk_ng, max(km.pct_kekal) kmk_kekal,
            count(*) filter (where me.tov_grade = 'A')::int tova, count(*) filter (where me.tov_grade = 'A' and me.grade = 'A')::int kekal
     from me
     left join g on g.class = me.class and g.subject = me.subject and g.aliran_label = me.aliran_label
     left join l on l.class = me.class and l.subject = me.subject and l.aliran_label = me.aliran_label
     left join (select session, term, subject, aliran_label, avg(ng) ng, 100.0 * avg((grade = 'A')::int) filter (where tov_grade = 'A') pct_kekal
                from v_result where session = $1 group by 1, 2, 3, 4) km
       on km.session = me.session and km.term = me.term and km.subject = me.subject and km.aliran_label = me.aliran_label
     left join benchmark bm on bm.session = me.session and bm.term = me.term and bm.aliran_label = me.aliran_label and bm.subject = me.subject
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

  // Every student this lecturer teaches in the selected semester, with the subject's results in both semesters
  // Only results the viewer may see (a Ketua Unit viewing a lecturer who also teaches another unit's subject sees that unit's rows only)
  const rsm = resultScope(user, 4, { session: "m.session", matric: "m.matric", subject: "m.subject" });
  const studentsP = q<StudentRow>(
    `with mine as (select * from (select distinct session, matric, student_name, class, aliran_label, subject from v_lecturer where session = $1 and term = $2 and staff_id = $3) m
                   where ${rsm.sql})
     select m.matric, m.student_name, m.class, m.aliran_label, m.subject, max(t.source) tov_src, max(t.basis) tov_basis,
            max(v.tov_grade) filter (where v.term = $2) tov, max(v.etr_grade) filter (where v.term = $2) etr,
            max(v.tov_ng) filter (where v.term = $2) tov_ng, max(v.etr_ng) filter (where v.term = $2) etr_ng,
            max(v.grade) filter (where v.term = 1) g1, max(v.grade) filter (where v.term = 2) g2,
            max(v.ng) filter (where v.term = 1) ng1, max(v.ng) filter (where v.term = 2) ng2
     from mine m
     join v_result v on v.session = $1 and v.matric = m.matric and v.subject = m.subject
     left join v_tov t on t.session = $1 and t.term = $2 and t.matric = m.matric and t.subject = m.subject
     group by 1, 2, 3, 4, 5 order by m.subject, m.class, m.aliran_label, m.student_name`, [session, term, me.id, ...rsm.params]);

  // TOV × PSPM grade matrix for both semesters (all of this lecturer's classes)
  const matrixP = q<{ term: number; aliran_label: string; tov: string | null; grade: string; n: number }>(
    `with ${LECTURER_RESULTS_CTE}
     select term, aliran_label, tov_grade tov, grade, count(*)::int n from lr
     where staff_id = $3 and grade is not null group by 1, 2, 3, 4`, [session, 0, me.id]);

  const [summary, classesAll, [cmp], studentsAll, matrixAll, slipAll, bands, scale, awardsAll, journeyAll] = await Promise.all([summaryP, classesP, cmpP, studentsP, matrixP, slipP, bandsP, scaleP, lecturerAwards(session, term, me.id),
    lecturerClassJourneys(user, session, me.id)]);
  const awards = awardsAll.filter(hasAward);
  // System filter (SDS / SES / Keseluruhan) applied to everything below the name card
  const sysOf = (label: string) => (label.startsWith("SDS") ? "SDS" : "SES");
  const sysHas = new Set(classesAll.map((c) => sysOf(c.aliran_label)));
  const sys = (sp.sys === "SDS" || sp.sys === "SES") && sysHas.has(sp.sys) ? sp.sys : "";
  const inSys = (label: string) => !sys || sysOf(label) === sys;
  const classes = classesAll.filter((c) => inSys(c.aliran_label));
  // A mixed class (SDS and SES students) has one row per sistem; count each kelas × subjek once
  const nKelas = new Set(classes.map((c) => `${c.class}|${c.subject}`)).size;
  const students = studentsAll.filter((r) => inSys(r.aliran_label));
  const slip = slipAll.filter((r) => inSys(r.aliran_label));
  const matrix = matrixAll.filter((m) => inSys(m.aliran_label));
  // matrix rows may now repeat a (tov, grade) pair across programmes; merge them
  const mx: MatrixCell[][] = [1, 2].map((t) => {
    const m = new Map<string, MatrixCell>();
    for (const c of matrix.filter((x) => x.term === t)) {
      const k = `${c.tov}|${c.grade}`;
      const prev = m.get(k);
      m.set(k, { tov: c.tov, grade: c.grade, n: (prev?.n ?? 0) + c.n });
    }
    return [...m.values()];
  });
  const mxAxis = matrixAxis(mx);
  // Perjalanan gred per kelas: both semesters whatever PSPM semester is picked; follows the sistem filter; on screen only (not in Download profil)
  const journeyRows = journeyAll.filter((r) => inSys(r.aliran_label));
  const journeySems: ClassJourneySem[] = ([1, 2] as const).map((t) => {
    const rows = journeyRows.filter((r) => r.term === t);
    const [a, b] = t === 1 ? ["I", "III"] : ["II", "IV"];
    const has34 = rows.some((r) => r.aliran_label === "SES-3|4"), hasOther = rows.some((r) => r.aliran_label !== "SES-3|4");
    const steps = ([["TOV", "tov", "tov"], ["D1", "d1", "diag"], ["D2", "d2", "diag"], ["D3", "d3", "diag"], ["PSPM", "pspm", "pspm"]] as const)
      .filter(([, k]) => k !== "d3" || rows.some((r) => r.d3.n > 0));   // D3 only when a class has D3 marks this semester
    return {
      title: `Semester ${has34 && hasOther ? `${a} / ${b}` : has34 ? b : a}`,
      labels: steps.map(([l]) => l),
      classes: rows.map((r) => ({
        key: `${r.class}|${r.subject}|${r.aliran_label}`, label: `${r.class} · ${r.subject} · ${SHORT[r.aliran_label] ?? r.aliran_label}`, n: r.n, etr: r.etr,
        points: steps.map(([label, k, kind]): JourneyPoint => ({ label, ng: r[k].ng, grade: null, mark: null, kind, n: r[k].n, of: r.n })),
      })),
    };
  });
  const journeyCard = journeyRows.length > 0 && (
    <Card id="perjalanan" className="mt-6 print:hidden" title="Perjalanan gred"
      hint="Min NG setiap kelas dari TOV ke D1, D2, D3 dan PSPM, bagi kedua-dua semester (tidak berubah dengan pilihan PSPM semester di atas).">
      <ClassJourneys sems={journeySems} />
    </Card>
  );
  const termName = (t: number) => (t === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV");
  const cur = summary.filter((s) => s.term === term);
  const curN = cur.reduce((a, s) => a + s.n, 0);
  const curBeza = curN ? cur.reduce((a, s) => a + Number(s.beza) * s.n, 0) / curN : null;
  const curEtr = curN ? cur.reduce((a, s) => a + Number(s.pct_etr) * s.n, 0) / curN : null;
  const genAt = new Date().toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "long", timeStyle: "short" });

  return (
    <>
      <PrintHeader title="PROFIL PENSYARAH" sub={`Sesi ${session} · ${termName(term)}${sys ? ` · ${sys}` : ""} · Dijana ${genAt} oleh ${user.code}`} />

      {user.role !== "lecturer" && (
        <div className="no-print mb-4">
          <Link href={`/lecturers?session=${encodeURIComponent(session)}&t=${term}`} className="text-sm font-medium text-navy-700 hover:underline">← Analisis pensyarah</Link>
        </div>
      )}

      <section className="rounded-2xl bg-navy-900 px-4 py-3.5 text-white sm:p-6 print:bg-white print:p-0 print:text-ink">
        <h1 className="text-lg font-bold leading-snug sm:text-3xl print:text-2xl print:text-navy-900">{me.name}</h1>
        <p className="mt-1 text-xs text-navy-100/80 sm:mt-2 sm:text-sm print:text-muted">
          {[me.code, ROLE_LABEL[me.role], me.unit ? `Unit ${me.unit}` : null, `Sesi ${session}`].filter(Boolean).join(" · ")}
        </p>
        {awards.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label={`Anugerah XPRO, ${termName(term)}`}>
            {awards.flatMap((a) => [
              ...awardsFor(term).filter((k) => a[k] && k !== "sapphire").map((k) => (
                <AwardBadge key={`${k}${a.subject}${a.aliran_label}`} kind={k}>{AWARD_NAME[k]} · {a.subject} {SISTEM[a.aliran_label]}</AwardBadge>)),
              ...a.sap.filter((c) => c.won).map((c) => (
                <AwardBadge key={`s${a.subject}${a.aliran_label}${c.jurusan}`} kind="sapphire">Sapphire #{c.rank} · {a.subject} {SISTEM[a.aliran_label]} {jur(c.jurusan)}</AwardBadge>)),
            ])}
          </div>
        )}
      </section>

      {/* 0. Session  1. PSPM semester  2. System  3. Downloads (slips follow the chosen session, semester and system) */}
      <div className="no-print mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <form action={`/lecturers/${me.code}`} className="flex">
          <SessionPick sessions={sessions} value={session} sys={sys} />
        </form>
        <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm sm:inline-grid">
          {[1, 2].map((t) => (t === 2 && !hasT2 ? null : (
            <Link key={t} href={`/lecturers/${me.code}?session=${encodeURIComponent(session)}&t=${t}${sys ? `&sys=${sys}` : ""}`} scroll={false}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center font-medium ${t === term ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{termName(t)}</Link>
          )))}
        </div>
        {sysHas.size > 0 && (
          <div className="grid grid-cols-3 rounded-xl border border-line bg-white p-1 text-sm sm:inline-grid sm:min-w-80">
            {([["SDS", "SDS"], ["SES", "SES"], ["", "Keseluruhan"]] as const).map(([k, label]) => {
              const ok = !k || sysHas.has(k);
              const on = sys === k;
              return ok ? (
                <Link key={label} href={`/lecturers/${me.code}?session=${encodeURIComponent(session)}&t=${term}${k ? `&sys=${k}` : ""}`} scroll={false}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center font-medium ${on ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{label}</Link>
              ) : (
                <span key={label} title={`Tiada kelas ${label} pada ${termName(term)}`} className="cursor-not-allowed rounded-lg px-3 py-1.5 text-center font-medium text-muted/40">{label}</span>
              );
            })}
          </div>
        )}
      </div>
      <div className="no-print mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Link href={`/lecturers/${me.code}/slip?session=${encodeURIComponent(session)}&t=${term}&kind=perancangan${sys ? `&sys=${sys}` : ""}`} className="btn-ghost min-h-9 px-2 py-1.5 text-center text-[13px] leading-tight sm:whitespace-nowrap sm:px-3 sm:text-sm">
          <DownloadIcon />Download slip perancangan</Link>
        <Link href={`/lecturers/${me.code}/slip?session=${encodeURIComponent(session)}&t=${term}${sys ? `&sys=${sys}` : ""}`} className="btn-ghost min-h-9 px-2 py-1.5 text-center text-[13px] leading-tight sm:whitespace-nowrap sm:px-3 sm:text-sm">
          <DownloadIcon />Download slip pencapaian</Link>
        <PrintButton ghost label="Download profil" className="col-span-2 min-h-9 px-2 py-1.5 text-[13px] leading-tight sm:whitespace-nowrap sm:px-3 sm:text-sm" />
      </div>

      {!cur.length ? <><div className="mt-6"><Empty>Tiada keputusan bagi kelas pensyarah ini untuk {termName(term)}.</Empty></div>{journeyCard}</> : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5 print:mt-4 print:grid-cols-5">
            {(() => {
              // Same figures as the charts below: weighted by candidates across this semester's classes
              const n = classes.reduce((t, c) => t + c.n, 0);
              const w = (f: (c: typeof classes[number]) => string | null) => {
                const xs = classes.filter((c) => f(c) !== null);
                const m = xs.reduce((t, c) => t + c.n, 0);
                return m ? xs.reduce((t, c) => t + Number(f(c)) * c.n, 0) / m : null;
              };
              const ng = w((c) => c.ng), kmk = w((c) => c.kmk_ng), bm = w((c) => c.bmkpm);
              const lj = w((c) => c.score);
              const d = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
              return (
                <>
                  <Stat label="Bil. pelajar" value={n} sub={`${nKelas} kelas`} />
                  <Stat label="Min NG PSPM" value={fmt.n2(ng)} />
                  <Stat label="Min KMK & BMKPM" value={
                    <span className="block space-y-0.5 text-base font-semibold leading-tight tabular-nums sm:text-lg">
                      {([["KMK", kmk], ["BMKPM", bm]] as const).map(([k, v]) => (
                        <span key={k} className="flex items-baseline justify-between gap-2">
                          <span><span className="text-xs font-medium text-muted">{k}</span> {fmt.n2(v)}</span>
                          <span className={`text-xs ${fmt.tone(d(ng, v))}`}>{fmt.sign(d(ng, v))}</span>
                        </span>
                      ))}
                    </span>} />
                  <Stat label="Lonjakan Min" value={fmt.sign(lj)} />
                  {(() => {
                    const ta = classes.reduce((t, c) => t + c.tova, 0), ka = classes.reduce((t, c) => t + c.kekal, 0);
                    return <Stat className="col-span-2 lg:col-span-1 print:col-span-1" label="Kekal A" value={kekalText(ka, ta)} sub={`${ka} / ${ta} pelajar TOV A`} />;
                  })()}
                </>
              );
            })()}
          </div>

          {(() => {
            // Grade attainment across the selected classes (PSPM grade counts)
            const tot = classes.reduce((t, c) => t + c.n, 0);
            const cnt = (gs: string[]) => classes.reduce((t, c) => t + gs.reduce((u, g) => u + Number(c.grades?.[g] ?? 0), 0), 0);
            const items: [string, number][] = [["% A", cnt(["A"])], ["% A−", cnt(["A-"])], ["% C+ dan ke atas", cnt(GRADES.slice(0, GRADES.indexOf("C+") + 1))]];
            return (
              <div className="stat mt-3">
                <p className="stat-label">Pencapaian gred PSPM</p>
                <div className="mt-2 grid grid-cols-3 divide-x divide-line">
                  {items.map(([k, n]) => (
                    <div key={k} className="px-2 text-center first:pl-0 last:pr-0">
                      <p className="text-2xl font-bold tabular-nums text-navy-900 sm:text-3xl">{tot ? `${((100 * n) / tot).toFixed(1)}%` : "—"}</p>
                      <p className="mt-0.5 text-xs font-medium text-navy-800">{k}</p>
                      <p className="text-[11px] text-muted">{n} / {tot} pelajar</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          <JumpNav items={[
            { id: "carta", label: "Prestasi" }, { id: "kelas", label: "Kelas" }, ...(journeyCard ? [{ id: "perjalanan", label: "Perjalanan gred" }] : []), { id: "sasaran", label: "TOV vs sasaran" },
            { id: "matriks", label: "Matriks gred" }, { id: "keputusan", label: "Keputusan pelajar" },
          ]} />
          <div id="carta" className="grid scroll-mt-16 gap-6 lg:grid-cols-2 print:mt-4 print:grid-cols-2 print:gap-4">
            <Card title="Prestasi min"
              hint="Min NG PSPM kelas tolak min NG subjek dan program yang sama.">
              <BenchmarkBars rows={[
                ...classes.map((c) => {
                  const p = SHORT[c.aliran_label] ?? c.aliran_label;
                  const vk = c.kmk_ng === null ? null : Number(c.ng) - Number(c.kmk_ng);
                  const vb = c.bmkpm === null ? null : Number(c.ng) - Number(c.bmkpm);
                  return {
                    label: `${c.class} · ${c.subject} · ${p}`, kmk: vk, bmkpm: vb,
                    detail: [`${c.n} pelajar · NG kelas ${fmt.n2(c.ng)}`,
                      vk === null ? "Tiada min KMK" : `Min KMK ${fmt.n2(c.kmk_ng)} → ${fmt.sign(vk)}`,
                      vb === null ? "Tiada data BMKPM" : `Min BMKPM ${fmt.n2(c.bmkpm)} → ${fmt.sign(vb)}`],
                  };
                }),
                ...(classes.length > 1 ? [(() => {
                  const wavg = (f: (c: typeof classes[number]) => number | null) => {
                    const xs = classes.map((c) => ({ v: f(c), n: c.n })).filter((x): x is { v: number; n: number } => x.v !== null);
                    const n = xs.reduce((a, x) => a + x.n, 0);
                    return n ? xs.reduce((a, x) => a + x.v * x.n, 0) / n : null;
                  };
                  const n = classes.reduce((a, c) => a + c.n, 0);
                  const k = wavg((c) => (c.kmk_ng === null ? null : Number(c.ng) - Number(c.kmk_ng)));
                  const b = wavg((c) => (c.bmkpm === null ? null : Number(c.ng) - Number(c.bmkpm)));
                  return { label: "Keseluruhan", strong: true, kmk: k, bmkpm: b,
                    detail: [`${n} pelajar, ${nKelas} kelas`, k === null ? "Tiada min KMK" : `vs min KMK ${fmt.sign(k)}`, b === null ? "Tiada data BMKPM" : `vs min BMKPM ${fmt.sign(b)}`] };
                })()] : []),
              ]} />
            </Card>
            <Card title="Prestasi lonjakan"
              hint="Lonjakan = min (NG PSPM − NG TOV). Kelas berbanding lonjakan semua pelajar KMK bagi subjek dan program yang sama.">
              <BenchmarkBars series={[{ key: "kelas", name: "Lonjakan kelas", color: "#3b47b0" }, { key: "kmk", name: "Lonjakan KMK", color: "#9aa0bb" }]}
                rows={[
                  ...classes.map((c) => ({
                    label: `${c.class} · ${c.subject} · ${SHORT[c.aliran_label] ?? c.aliran_label}`,
                    kelas: c.score === null ? null : Number(c.score), kmk: c.subject_mean === null ? null : Number(c.subject_mean),
                    detail: [`${c.n} pelajar`, `Lonjakan kelas ${fmt.sign(c.score)}`, `Lonjakan KMK ${fmt.sign(c.subject_mean)}`, `Beza lonjakan ${fmt.sign(c.beza)}`],
                  })),
                  ...(classes.length > 1 ? [(() => {
                    const n = classes.reduce((a, c) => a + c.n, 0);
                    const w = (f: (c: typeof classes[number]) => string | null) => classes.reduce((a, c) => a + Number(f(c) ?? 0) * c.n, 0) / n;
                    const k = w((c) => c.score), m = w((c) => c.subject_mean);
                    return { label: "Keseluruhan", strong: true, kelas: k, kmk: m,
                      detail: [`${n} pelajar, ${nKelas} kelas`, `Lonjakan kelas ${fmt.sign(k)}`, `Lonjakan KMK ${fmt.sign(m)}`, `Beza lonjakan ${fmt.sign(k - m)}`] };
                  })()] : []),
                ]} />
            </Card>
            <Card title="Kekal A" hint="Pelajar TOV A yang kekal A dalam PSPM, dalam peratus dan bilangan bagi setiap kelas.">
              <KekalBars rows={[
                ...classes.map((c) => ({ label: `${c.class} · ${c.subject} · ${SHORT[c.aliran_label] ?? c.aliran_label}`, kekal: c.kekal, tova: c.tova,
                  kmk: c.kmk_kekal === null ? null : Number(c.kmk_kekal) })),
                ...(classes.length > 1 ? [{ label: "Keseluruhan", strong: true, kekal: classes.reduce((t, c) => t + c.kekal, 0), tova: classes.reduce((t, c) => t + c.tova, 0), kmk: null }] : []),
              ]} />
            </Card>
            <Card title="Taburan gred" hint="Peratus pelajar mengikut gred PSPM">
              <GradeSpread labelWidth={132} rows={withTotal(classes.map((c) => ({ label: `${c.class} · ${c.subject} · ${SHORT[c.aliran_label] ?? c.aliran_label}`, counts: c.grades ?? {} })))} />
            </Card>
            <Card className="lg:col-span-2 print:col-span-2" title="Taburan lepas sasaran" hint="Peratus pelajar mengikut jarak gred PSPM dari gred sasaran. Pelajar tanpa TOV tidak dikira.">
              <GradeSpread labelWidth={132} cats={LEPAS_CATS} rows={withTotal(classes.map((c) => ({ label: `${c.class} · ${c.subject} · ${SHORT[c.aliran_label] ?? c.aliran_label}`, counts: c.lepas ?? {} })))} />
            </Card>
          </div>

          <Card id="kelas" className="mt-6 print:mt-4" title="Kelas" hint="Tekan kelas untuk senarai pelajar. Beza lonjakan = lonjakan kelas tolak lonjakan KMK (subjek dan program sama).">
            {/* Laptop and print: one row per class */}
            <div className="hidden overflow-x-auto md:block print:block">
              <table className="tbl text-sm">
                <thead>
                  <tr>
                    <th>Kelas</th><th>Sistem</th><th className="num">Pelajar</th><th className="num">Min NG</th><th className="num">% A</th>
                    <th className="num">Capai sasaran</th><th className="num">Lonjakan</th><th className="num">Lonjakan KMK</th><th className="num">Beza lonjakan</th><th className="num">Kekal A</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map((c) => (
                    <tr key={c.class + c.subject + c.aliran_label}>
                      <td><Link href={listHref({ session, t: term, sub: c.subject, class: c.class, p: c.aliran_label, staff: me.code })} className="font-semibold text-navy-700 hover:underline">{c.class} · {c.subject}</Link><Go /></td>
                      <td className="text-muted">{SHORT[c.aliran_label] ?? c.aliran_label}</td>
                      <td className="num">{c.n}</td><td className="num font-semibold">{fmt.n2(c.ng)}</td><td className="num">{fmt.n0(c.pct_a)}%</td>
                      <td className="num">{fmt.n0(c.pct_etr)}%</td><td className="num">{fmt.sign(c.score)}</td><td className="num text-muted">{fmt.sign(c.subject_mean)}</td>
                      <td className={`num font-bold ${fmt.tone(c.beza)}`}>{fmt.sign(c.beza)}</td>
                      <td className="num"><KekalCell kekal={c.kekal} tova={c.tova} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: one compact card per class */}
            <div className="-mx-5 divide-y divide-line md:hidden print:hidden">
              {classes.map((c) => (
                <Link key={c.class + c.subject + c.aliran_label} href={listHref({ session, t: term, sub: c.subject, class: c.class, p: c.aliran_label, staff: me.code })}
                  className="block px-5 py-3 active:bg-navy-50">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-navy-900">{c.class} · {c.subject}
                      <span className="chip ml-2 bg-navy-50 px-2 py-0.5 align-middle text-[11px] text-navy-800">{SHORT[c.aliran_label] ?? c.aliran_label}</span></p>
                    <p className="text-xs text-muted">{c.n} pelajar<Go /></p>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                    {([["Min NG", fmt.n2(c.ng)], ["% A", `${fmt.n0(c.pct_a)}%`], ["Capai sasaran", `${fmt.n0(c.pct_etr)}%`]] as const).map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-paper py-1.5"><p className="text-[10px] text-muted">{k}</p><p className="text-sm font-bold tabular-nums text-navy-900">{v}</p></div>
                    ))}
                    <div className="rounded-lg bg-paper py-1.5">
                      <p className="text-[10px] text-muted">Lonjakan</p>
                      <p className="text-sm font-bold tabular-nums text-navy-900">{fmt.sign(c.score)}</p>
                      <p className={`text-[10px] font-semibold tabular-nums ${fmt.tone(c.beza) || "text-muted"}`}>{fmt.sign(c.beza)} vs KMK</p>
                    </div>
                    <div className="col-span-4 rounded-lg bg-paper py-1 text-[11px] text-muted">Kekal A <b className="text-navy-900">{kekalText(c.kekal, c.tova)}</b>{c.tova > 0 ? ` (${c.kekal}/${c.tova})` : ""}</div>
                  </div>
                </Link>
              ))}
            </div>
            {summary.length > cur.length && (
              <div className="mt-4 border-t border-line pt-3 text-sm">
                <p className="hint mb-2">Semua semester · beza lonjakan dan kedudukan dalam subjek</p>
                {summary.map((s) => (
                  <p key={`${s.term}${s.subject}`} className="flex justify-between py-0.5">
                    <span className="text-muted">{termName(s.term)} · {s.subject}</span>
                    <span className="tabular-nums"><span className={fmt.tone(s.beza)}>{fmt.sign(s.beza)}</span> <span className="text-muted">· {s.rank}/{s.of}</span></span>
                  </p>
                ))}
              </div>
            )}
          </Card>

          {journeyCard}

          <Card id="sasaran" className="mt-6 print:mt-4 print:break-inside-auto" title="TOV vs SASARAN vs PSPM">
            <PdpSlip slips={buildSlips(slip, bands, scale, term)} semester={termName(term)} />
          </Card>

          <LecturerMatrixList mx={mx} axis={mxAxis} rows={students} session={session} term={term as 1 | 2} />
        </>
      )}
      <p className="print-only mt-6 text-[10px] text-muted">Dokumen sulit untuk kegunaan warga kerja Kolej Matrikulasi Kedah sahaja.</p>
    </>
  );
}
