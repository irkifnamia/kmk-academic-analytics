import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, pageSession } from "@/lib/session";
import { qc as q } from "@/lib/db";
import { studentScope, resultScope } from "@/lib/students";
import { Card, PrintHeader, Stat, fmt } from "@/components/ui";
import { JourneyPicker, PrintButton, type JourneyPoint, type JourneySubject } from "@/components/charts";
import { GRADE_COLOR, BAND_COLOR } from "@/components/palette";
import { GradeMatrix, matrixAxis, type MatrixCell } from "@/components/GradeMatrix";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ matric: string }> }) {
  return { title: `Profil ${decodeURIComponent((await params).matric)}` };
}

function GradePill({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  const dark = ["A", "A-", "C", "C-", "D+", "D", "F"].includes(g);
  return <span className="inline-flex min-w-9 justify-center rounded-md px-1.5 py-0.5 text-xs font-bold" style={{ background: GRADE_COLOR[g], color: dark ? "#fff" : "#1a1f3d" }}>{g}</span>;
}

function NoTov() {
  return <span className="whitespace-nowrap rounded-full bg-kred-50 px-2 py-0.5 text-[11px] font-semibold text-kred-700">Tiada TOV</span>;
}
/** Semester-one TOV with where it came from (SPM subject and grade, or the Diagnostik 1 mark). */
function TovCell({ g, src, basis, has }: { g: string | null; src: string | null; basis: string | null; has: boolean }) {
  if (!g) return has ? <NoTov /> : <span className="text-muted">—</span>;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><GradePill g={g} /><span className="text-[11px] leading-tight text-muted">{src}<br />{basis}</span></span>;
}


export default async function StudentProfile({
  params, searchParams,
}: { params: Promise<{ matric: string }>; searchParams: Promise<{ session?: string }> }) {
  const user = await requireUser();
  const { matric } = await params;
  const session = await pageSession((await searchParams).session);

  // Every user may open every student's profile: class and lecturers are not results.
  // Results follow the usual rules: subjects by resultScope; PNGS / PNGK only for students within studentScope.
  const scope = studentScope(user, 3);
  const [s] = await q<{ matric: string; name: string; gender: string | null; aliran: string; jurusan: string; label: string; class1: string; class2: string | null; ok: boolean }>(
    `select s.matric, s.name, s.gender, e.aliran, a.jurusan, a.label, e.class class1,
            (select class from enrolment x where x.session = e.session and x.term = 2 and x.matric = e.matric) class2,
            (${scope.sql}) ok
     from student s join enrolment e on e.matric = s.matric and e.session = $1 and e.term = 1
     join aliran a on a.code = e.aliran
     where s.matric = $2`, [session, decodeURIComponent(matric), ...scope.params]);
  if (!s) notFound();
  // Only subjects whose results this user may see (lecturers: own subject, or every subject of their own students)
  const rs = resultScope(user, 3);
  const ses34 = s.label === "SES-3|4";
  const semName = (t: number) => (ses34 ? (t === 1 ? "Sem III" : "Sem IV") : (t === 1 ? "Sem I" : "Sem II"));

  const termsP = !s.ok ? Promise.resolve([]) : q<{ term: number; pngs: string; pngk: string; catatan1: string | null; catatan2: string | null; rank: number; of: number; avg_aliran: string }>(
    `select st.term, st.pngs, st.pngk, st.catatan1, st.catatan2,
            (select count(*) + 1 from student_term x join enrolment y on y.session = x.session and y.term = x.term and y.matric = x.matric
              where x.session = st.session and x.term = st.term and y.aliran = $3 and x.pngk > st.pngk)::int rank,
            (select count(*) from student_term x join enrolment y on y.session = x.session and y.term = x.term and y.matric = x.matric
              where x.session = st.session and x.term = st.term and y.aliran = $3)::int "of",
            (select avg(x.pngs) from student_term x join enrolment y on y.session = x.session and y.term = x.term and y.matric = x.matric
              where x.session = st.session and x.term = st.term and y.aliran = $3) avg_aliran
     from student_term st where st.session = $1 and st.matric = $2 order by st.term`, [session, s.matric, s.aliran]);

  const subjectsP = q<{
    subject: string; unit: string | null;
    tov1: string | null; etr1: string | null; tov1_ng: string | null; etr1_ng: string | null; src1: string | null; basis1: string | null;
    tov2: string | null; etr2: string | null; tov2_ng: string | null; etr2_ng: string | null; g1: string | null; g2: string | null; ng1: string | null; ng2: string | null;
    s1: string | null; s2: string | null; b1: string | null; b2: string | null; c1: string | null; c2: string | null;
  }>(
    `select v.subject, max(v.unit) unit,
            max(v.tov_grade) filter (where v.term = 1) tov1, max(v.etr_grade) filter (where v.term = 1) etr1,
            max(v.tov_ng) filter (where v.term = 1) tov1_ng, max(v.etr_ng) filter (where v.term = 1) etr1_ng,
            max(t.source) filter (where v.term = 1) src1, max(t.basis) filter (where v.term = 1) basis1,
            max(v.tov_grade) filter (where v.term = 2) tov2, max(v.etr_grade) filter (where v.term = 2) etr2,
            max(v.tov_ng) filter (where v.term = 2) tov2_ng, max(v.etr_ng) filter (where v.term = 2) etr2_ng,
            max(v.grade) filter (where v.term = 1) g1, max(v.grade) filter (where v.term = 2) g2,
            max(v.ng) filter (where v.term = 1) ng1, max(v.ng) filter (where v.term = 2) ng2,
            max(v.score) filter (where v.term = 1) s1, max(v.score) filter (where v.term = 2) s2,
            max(v.band) filter (where v.term = 1) b1, max(v.band) filter (where v.term = 2) b2,
            (select avg(x.ng) from v_result x where x.session = v.session and x.term = 1 and x.class = max(v.class) filter (where v.term = 1) and x.subject = v.subject) c1,
            (select avg(x.ng) from v_result x where x.session = v.session and x.term = 2 and x.class = max(v.class) filter (where v.term = 2) and x.subject = v.subject) c2
     from v_result v left join v_tov t on t.session = v.session and t.term = v.term and t.matric = v.matric and t.subject = v.subject
     where v.session = $1 and v.matric = $2 and ${rs.sql} group by v.session, v.subject order by v.subject`, [session, s.matric, ...rs.params]);

  // Diagnostik 1 / 2 and PSPM per subject and semester
  const diagP = q<{ subject: string; term: number; test: number; mark: string | null; grade: string | null; ng: string | null }>(
    `select subject, term, test, mark, grade, ng from v_diag v where session = $1 and matric = $2 and ${rs.sql}
     union all
     select subject, term, 9, null, grade, ng from v_result v where session = $1 and matric = $2 and ${rs.sql}`, [session, s.matric, ...rs.params]);
  // TOV and sasaran per subject and semester from the roster, so the journey works before PSPM is out
  const rosterP = q<{ subject: string; term: number; tov_grade: string | null; tov_ng: string | null; etr_grade: string | null; etr_ng: string | null }>(
    `select subject, term, max(tov_grade) tov_grade, max(tov_ng) tov_ng, max(etr_grade) etr_grade, max(etr_ng) etr_ng
     from v_roster v where session = $1 and matric = $2 and ${rs.sql} group by 1, 2`, [session, s.matric, ...rs.params]);
  // How many of the student's subjects are hidden from this user (shown as a note, never the subjects themselves)
  const hiddenP = q<{ n: number }>(
    `select count(distinct v.subject)::int n from v_roster v where v.session = $1 and v.matric = $2 and not ${rs.sql}`, [session, s.matric, ...rs.params]);
  // Lecturers of every subject the student's class takes, in each semester: shown to every user, even before PSPM
  const lecturersP = q<{ subject: string; l1: string | null; l2: string | null }>(
    `select tc.subject,
            string_agg(st.name || ' (' || st.code || ')', ', ' order by st.name) filter (where tc.term = 1 and tc.class = $2) l1,
            string_agg(st.name || ' (' || st.code || ')', ', ' order by st.name) filter (where tc.term = 2 and tc.class = $3) l2
     from teaching tc join staff st on st.id = tc.staff_id
     where tc.session = $1 and ((tc.term = 1 and tc.class = $2) or (tc.term = 2 and tc.class = $3))
     group by 1 order by 1`, [session, s.class1, s.class2 ?? s.class1]);
  const [terms, subjects, diag, [{ n: hidden }], lecturers, roster] = await Promise.all([termsP, subjectsP, diagP, hiddenP, lecturersP, rosterP]);
  const diagSubjects = [...new Set(diag.filter((d) => d.test < 9).map((d) => d.subject))].sort();
  // Columns per semester: D1, D2, D3 (only when a D3 mark exists), then PSPM (stored as test 9 above)
  const DCOLS: [string, number][] = [["D1", 1], ["D2", 2], ...(diag.some((d) => d.test === 3) ? [["D3", 3] as [string, number]] : []), ["PSPM", 9]];
  // Perjalanan gred, one subject: TOV I, D1–D3 and PSPM of Sem I, then D1–D3 and PSPM of Sem II (TOV II = PSPM I)
  const num = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));
  const tests = DCOLS.map(([, k]) => k).filter((k) => k !== 9);
  const roman = (t: number) => semName(t).replace("Sem ", "");
  const journeySubjects: JourneySubject[] = [...new Set(roster.map((r) => r.subject))].sort().map((sub) => {
    const r1 = roster.find((r) => r.subject === sub && r.term === 1), r2 = roster.find((r) => r.subject === sub && r.term === 2);
    const pt = (t: number, k: number): JourneyPoint => {
      const d = diag.find((x) => x.subject === sub && x.term === t && x.test === k);
      return { label: `${k === 9 ? "PSPM" : "D" + k} ${roman(t)}`, ng: num(d?.ng), grade: d?.grade ?? null, mark: num(d?.mark), kind: k === 9 ? "pspm" : "diag" };
    };
    const sem1 = [...tests.map((k) => pt(1, k)), pt(1, 9)];
    const sem2 = [...tests.map((k) => pt(2, k)), pt(2, 9)];
    const points: JourneyPoint[] = [{ label: `TOV ${roman(1)}`, ng: num(r1?.tov_ng), grade: r1?.tov_grade ?? null, mark: null, kind: "tov" }, ...sem1];
    if (sem2.some((x) => x.ng !== null)) points.push(...sem2);
    while (points.length > 2 && points.at(-1)!.ng === null) points.pop();   // stop at the last mark in
    const hasSem2 = points.length > sem1.length + 1;
    return { subject: sub, points, etr1: num(r1?.etr_ng), etr2: hasSem2 ? num(r2?.etr_ng) : null, etr1Grade: r1?.etr_grade ?? null,
      etr2Grade: r2?.etr_grade ?? null, split: hasSem2 ? `PSPM ${roman(1)}` : null, end1: points[Math.min(sem1.length, points.length - 1)].label };
  });
  const journeyAll = subjects.length
    ? subjects.map((r) => ({ subject: r.subject, tov: num(r.tov1_ng), p1: num(r.ng1), p2: num(r.ng2) }))
    : journeySubjects.map((j) => ({ subject: j.subject, tov: j.points[0].ng, p1: null, p2: null }));
  const journeyLabels: [string, string, string] = [`TOV ${roman(1)}`, `PSPM ${roman(1)}`, `PSPM ${roman(2)}`];
  const journeyCard = (
    <Card title="Perjalanan gred" hint={<><span className="print:hidden">Nilai gred setiap subjek dari TOV ke PSPM. Pilih satu subjek untuk Diagnostik sekali.</span><span className="hidden print:inline">Nilai gred setiap subjek dari TOV ke PSPM, kemudian setiap subjek dengan Diagnostik.</span></>}>
      <JourneyPicker all={journeyAll} labels={journeyLabels} subjects={journeySubjects} />
    </Card>
  );
  const dcell = (sub: string, term: number, test: number) => diag.find((d) => d.subject === sub && d.term === term && d.test === test);
  const last = terms.at(-1);
  const lastTerm = last?.term ?? 1;
  // Sasaran judged on the latest PSPM, against that semester's own TOV + 1 grade
  const latest = (r: (typeof subjects)[number]) => (lastTerm === 2 && r.ng2 !== null
    ? { ng: r.ng2, etr: r.etr2, etr_ng: r.etr2_ng } : { ng: r.ng1, etr: r.etr1, etr_ng: r.etr1_ng });
  const reached = subjects.filter((r) => { const x = latest(r); return x.etr_ng !== null && x.ng !== null && Number(x.ng) >= Number(x.etr_ng); });
  const below = subjects.filter((r) => { const x = latest(r); return x.etr_ng !== null && x.ng !== null && Number(x.ng) < Number(x.etr_ng); });
  // Two or three plain-language observations: standing in the aliran, biggest climb since TOV, weakest subject against the class
  const insights: React.ReactNode[] = [];
  if (last && last.of > 0) {
    const gap = Number(last.pngs) - Number(last.avg_aliran), share = last.rank / last.of;
    const where = share <= 0.25 ? "suku teratas" : share <= 0.5 ? "separuh atas" : share <= 0.75 ? "separuh bawah" : "suku terbawah";
    insights.push(<>Berbanding aliran {s.aliran}: PNGS {semName(last.term)} {Math.abs(gap) < 0.005 ? "sama dengan min" : <><b>{fmt.n2(Math.abs(gap))} {gap > 0 ? "di atas" : "di bawah"}</b> min</>} ({fmt.n2(last.avg_aliran)}); PNGK di <b>{where}</b> (kedudukan {last.rank} / {last.of}).</>);
  }
  const latestGrade = (r: (typeof subjects)[number]) => (lastTerm === 2 && r.g2 ? { g: r.g2, ng: r.ng2, c: r.c2 } : { g: r.g1, ng: r.ng1, c: r.c1 });
  const climb = subjects.filter((r) => r.tov1_ng !== null && latestGrade(r).ng !== null)
    .map((r) => ({ r, d: Number(latestGrade(r).ng) - Number(r.tov1_ng) })).sort((a, b) => b.d - a.d)[0];
  if (climb && climb.d > 0) insights.push(<>Lonjakan terbesar sejak TOV: <b>{climb.r.subject}</b> ({climb.r.tov1} → {latestGrade(climb.r).g}, {fmt.sign(climb.d)}).</>);
  const vsClass = subjects.filter((r) => latestGrade(r).ng !== null && latestGrade(r).c !== null)
    .map((r) => ({ r, d: Number(latestGrade(r).ng) - Number(latestGrade(r).c) })).sort((a, b) => a.d - b.d);
  if (vsClass.length) {
    const w = vsClass[0];
    insights.push(w.d < -0.05
      ? <>Paling jauh di bawah rakan sekelas: <b>{w.r.subject}</b> ({latestGrade(w.r).g}, {fmt.n2(Math.abs(w.d))} di bawah min kelas {fmt.n2(latestGrade(w.r).c)}).</>
      : <>Setanding atau lebih baik daripada min kelas dalam semua subjek.</>);
  }
  const mx: MatrixCell[][] = ([["g1", "tov1"], ["g2", "tov2"]] as const).map(([k, t]) =>
    subjects.filter((r) => r[k]).map((r) => ({ tov: r[t], grade: r[k]!, n: 1, labels: [r.subject] })));
  const mxAxis = matrixAxis(mx);
  const genAt = new Date().toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "long", timeStyle: "short" });

  return (
    <>
      <PrintHeader title="PROFIL PELAJAR" sub={`Sesi ${session} · Dijana ${genAt} oleh ${user.code}`} />

      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <Link href={`/students?session=${encodeURIComponent(session)}`} className="text-sm font-medium text-navy-700 hover:underline">← Analisis pelajar</Link>
        <PrintButton ghost label="Download profil" className="min-h-9 py-1.5" />
      </div>

      <section className="rounded-2xl bg-navy-900 px-4 py-3.5 text-white sm:p-6 print:bg-white print:p-0 print:text-ink">
        <h1 className="text-lg font-bold leading-snug sm:text-3xl print:text-2xl print:text-navy-900">{s.name}</h1>
        <p className="mt-1 text-xs text-navy-100/80 sm:mt-2 sm:text-sm print:text-muted">
          {[s.matric, s.gender === "L" ? "Lelaki" : s.gender === "P" ? "Perempuan" : null, `${s.aliran} ${s.jurusan}`, s.label,
            `Kelas ${s.class1}${s.class2 && s.class2 !== s.class1 ? ` → ${s.class2}` : ""}`, `Sesi ${session}`].filter(Boolean).join(" · ")}
        </p>
      </section>

      {hidden > 0 && (
        <p className="no-print mt-4 rounded-xl bg-navy-50 px-4 py-2.5 text-sm text-navy-900">
          {hidden} subjek lain pelajar ini tidak dipaparkan. Anda boleh melihat keputusan subjek yang anda ajar; semua subjek hanya bagi pelajar kelas anda.
        </p>
      )}

      <Card className="mt-6 print:mt-4" title="Pensyarah" hint={`Pensyarah setiap subjek kelas ${s.class1}${s.class2 && s.class2 !== s.class1 ? ` (${semName(1)}) dan ${s.class2} (${semName(2)})` : ""}.`}>
        {!lecturers.length ? <p className="text-sm text-muted">Senarai pensyarah × kelas belum dimuat naik untuk sesi ini.</p> : (
          <div className="overflow-x-auto">
            <table className="tbl print-compact">
              <thead><tr><th>Subjek</th><th>{semName(1)}{s.class1 ? ` · ${s.class1}` : ""}</th><th>{semName(2)}{s.class2 ? ` · ${s.class2}` : ""}</th></tr></thead>
              <tbody>{lecturers.map((r) => (
                <tr key={r.subject}><td className="font-semibold text-navy-900">{r.subject}</td>
                  <td>{r.l1 ?? <span className="text-muted">—</span>}</td>
                  <td>{r.l2 ?? <span className="text-muted">—</span>}{r.l1 && r.l2 && r.l1 !== r.l2 && <span className="chip ml-1.5 bg-amber-50 text-[11px] text-amber-800 ring-1 ring-amber-200">bertukar</span>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>

      {!s.ok && <p className="no-print mt-4 rounded-xl bg-navy-50 px-4 py-2.5 text-sm text-navy-900">PNGS dan PNGK pelajar ini tidak dipaparkan kerana pelajar ini bukan dalam subjek atau kelas anda.</p>}

      {subjects.length > 0 || terms.length > 0 ? <>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4 print:mt-4 print:grid-cols-4">
        {terms.map((t) => (
          <Stat key={t.term} label={`PNGS ${semName(t.term)}`} value={fmt.n2(t.pngs)} sub={`min aliran ${fmt.n2(t.avg_aliran)}`} />
        ))}
        <Stat label="PNGK" value={fmt.n2(last?.pngk)} sub={last ? `kedudukan ${last.rank} / ${last.of} dalam ${s.aliran}` : undefined} />
        <Stat label="Capai sasaran" value={`${reached.length} / ${reached.length + below.length}`} sub="subjek, keputusan terkini" tone={below.length ? "neg" : undefined} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr] print:mt-4 print:grid-cols-1 print:gap-4">
        {journeyCard}
        <Card title="Ringkasan" className="print:order-first">
          <ul className="space-y-3 text-sm">
            <li className="flex gap-3"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-navy-600" />
              <span>{reached.length ? <>Mencapai sasaran dalam <b>{reached.map((r) => r.subject).join(", ")}</b>.</> : "Tidak mencapai sasaran dalam mana-mana subjek."}</span></li>
            {below.length > 0 && <li className="flex gap-3"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-kred-600" />
              <span>Perlu sokongan dalam <b>{below.map((r) => `${r.subject} (sasaran ${latest(r).etr})`).join(", ")}</b>.</span></li>}
            {terms.length === 2 && <li className="flex gap-3"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-kgold-ink" />
              <span>{Math.abs(Number(terms[1].pngs) - Number(terms[0].pngs)) < 0.005 ? <>PNGS kekal {fmt.n2(terms[1].pngs)} bagi kedua-dua semester.</> : <>PNGS {Number(terms[1].pngs) > Number(terms[0].pngs) ? "meningkat" : "menurun"} dari {fmt.n2(terms[0].pngs)} ke {fmt.n2(terms[1].pngs)} ({fmt.sign(Number(terms[1].pngs) - Number(terms[0].pngs))}).</>}</span></li>}
            {insights.map((t, i) => (
              <li key={i} className="flex gap-3"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-navy-600/40" /><span>{t}</span></li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6 print:mt-4" title="Matriks gred TOV vs PSPM" hint="Setiap subjek diletakkan mengikut gred TOV (baris, di kiri) dan gred PSPM sebenar (lajur, di atas). Kiri pepenjuru = lebih baik daripada TOV.">
        <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2 print:gap-4">
          {mx.map((cells, i) => <GradeMatrix key={i} title={`PSPM ${semName(i + 1)}`} cells={cells} axis={mxAxis} />)}
        </div>
      </Card>

      <Card className="mt-6" title="Keputusan subjek" hint="TOV semester pertama daripada SPM atau Diagnostik 1; TOV semester kedua = PSPM semester pertama. Sasaran = TOV + 1 gred. Lonjakan = NG PSPM − NG TOV.">
        <div className="hidden overflow-x-auto md:block print:block">
          <table className="tbl print-compact">
            <thead>
              <tr><th rowSpan={2}>Subjek</th>
                <th colSpan={5} className="border-l border-line text-center">{semName(1)}</th>
                <th colSpan={4} className="border-l border-line text-center">{semName(2)}</th></tr>
              <tr><th className="border-l border-line">TOV (asas)</th><th className="text-center">Sasaran</th><th className="text-center">PSPM</th><th className="num">Lonjakan</th><th className="num">Min kelas</th>
                <th className="border-l border-line text-center">TOV</th><th className="text-center">Sasaran</th><th className="text-center">PSPM</th><th className="num">Lonjakan</th></tr>
            </thead>
            <tbody>{subjects.map((r) => (
              <tr key={r.subject}>
                <td><span className="font-semibold text-navy-900">{r.subject}</span> <span className="text-xs text-muted">{r.unit}</span></td>
                <td className="border-l border-line"><TovCell g={r.tov1} src={r.src1} basis={r.basis1} has={r.g1 !== null} /></td>
                <td className="text-center text-xs font-semibold text-muted">{r.etr1 ?? "—"}</td>
                <td className="text-center"><GradePill g={r.g1} /></td>
                <td className="num text-xs">{fmt.sign(r.s1)} {r.b1 && <span className="ml-1 rounded px-1 text-[10px] font-bold text-white" style={{ background: BAND_COLOR[r.b1] }}>{r.b1}</span>}</td>
                <td className="num text-xs text-muted">{fmt.n2(r.c1)}</td>
                <td className="border-l border-line text-center">{r.g2 !== null || r.tov2 ? <GradePill g={r.tov2} /> : null}{!r.tov2 && r.g2 !== null && <NoTov />}</td>
                <td className="text-center text-xs font-semibold text-muted">{r.etr2 ?? "—"}</td>
                <td className="text-center"><GradePill g={r.g2} /></td>
                <td className="num text-xs">{fmt.sign(r.s2)} {r.b2 && <span className="ml-1 rounded px-1 text-[10px] font-bold text-white" style={{ background: BAND_COLOR[r.b2] }}>{r.b2}</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="-mx-5 divide-y divide-line md:hidden print:hidden">
          {subjects.map((r) => (
            <div key={r.subject} className="px-5 py-3">
              <div className="flex items-center justify-between">
                <p><span className="font-semibold text-navy-900">{r.subject}</span> <span className="text-xs text-muted">{r.unit}</span></p>
                <p className="text-right text-xs text-muted">TOV {r.tov1 ? <><GradePill g={r.tov1} /> <span>{r.src1} {r.basis1}</span></> : <NoTov />}</p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-paper p-2"><p className="text-muted">PSPM {semName(1).replace("Sem ", "")} · sasaran {r.etr1 ?? "—"}</p><p className="mt-1"><GradePill g={r.g1} /> <span className="ml-1 tabular-nums">{fmt.sign(r.s1)}</span></p></div>
                <div className="rounded-lg bg-paper p-2"><p className="text-muted">PSPM {semName(2).replace("Sem ", "")} · TOV {r.tov2 ?? "—"} · sasaran {r.etr2 ?? "—"}</p><p className="mt-1"><GradePill g={r.g2} /> <span className="ml-1 tabular-nums">{fmt.sign(r.s2)}</span></p></div>
              </div>
            </div>
          ))}
        </div>
      </Card>
      </> : (<>
        {journeySubjects.some((j) => j.points.some((x) => x.ng !== null)) && <div className="mt-6 print:mt-4">{journeyCard}</div>}
        <Card className="mt-6 print:mt-4" title="Keputusan subjek">
          <p className="text-sm text-muted">{s.ok || hidden === 0 ? "Keputusan PSPM pelajar ini belum ada untuk sesi ini." : "Tiada keputusan pelajar ini yang boleh dipaparkan kepada anda."}</p>
        </Card>
      </>)}

      {diagSubjects.length > 0 && (
        <Card className="mt-6 print:break-inside-auto" title="Diagnostik" hint="Markah (%) dan gred Diagnostik 1, 2 dan 3, dengan gred PSPM semester yang sama.">
          <div className="hidden overflow-x-auto md:block print:block">
            <table className="tbl text-sm">
              <thead>
                <tr><th rowSpan={2}>Subjek</th>{[1, 2].map((t) => <th key={t} colSpan={DCOLS.length} className="text-center">{semName(t)}</th>)}</tr>
                <tr>{[1, 2].flatMap((t) => DCOLS.map(([l, k]) => <th key={`${t}${k}`} className="text-center text-xs">{l}</th>))}</tr>
              </thead>
              <tbody>
                {diagSubjects.map((sub) => (
                  <tr key={sub}>
                    <td className="font-semibold text-navy-900">{sub}</td>
                    {[1, 2].flatMap((t) => DCOLS.map(([, k]) => {
                      const c = dcell(sub, t, k);
                      return <td key={`${t}${k}`} className="whitespace-nowrap text-center">{!c ? <span className="text-muted">—</span> : <>{c.mark !== null && <span className="mr-1 tabular-nums">{Number(c.mark).toFixed(0)}%</span>}<GradePill g={c.grade} /></>}</td>;
                    }))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="-mx-5 divide-y divide-line md:hidden print:hidden">
            {diagSubjects.map((sub) => (
              <div key={sub} className="px-5 py-3">
                <p className="font-semibold text-navy-900">{sub}</p>
                {[1, 2].filter((t) => DCOLS.some(([, k]) => dcell(sub, t, k))).map((t) => (
                  <div key={t} className="mt-1.5 grid items-center gap-2 text-xs" style={{ gridTemplateColumns: `4.5rem repeat(${DCOLS.length}, minmax(0, 1fr))` }}>
                    <span className="text-muted">{semName(t)}</span>
                    {DCOLS.map(([l, k]) => {
                      const c = dcell(sub, t, Number(k));
                      return <span key={l} className="text-center"><span className="block text-[10px] text-muted">{l}</span>{!c ? "—" : <>{c.mark !== null && <span className="mr-1 tabular-nums">{Number(c.mark).toFixed(0)}%</span>}<GradePill g={c.grade} /></>}</span>;
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Card>
      )}

      <p className="print-only mt-6 text-[10px] text-muted">Dokumen sulit untuk kegunaan warga kerja Kolej Matrikulasi Kedah sahaja.</p>
    </>
  );
}
