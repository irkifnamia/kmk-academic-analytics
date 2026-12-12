import Link from "next/link";
import { pick, named } from "@/lib/multi";
import { qc as q } from "@/lib/db";
import { requireUser, currentSession, staffScope } from "@/lib/session";
import { studentScope, resultScope, unrestricted, PNGS_BINS } from "@/lib/students";
import { sessionMeta } from "@/lib/meta";
import { listHref, type ListFilter } from "@/lib/links";
import { Card, PrintHeader, Empty, ScopeNote, fmt } from "@/components/ui";
import { PrintButton } from "@/components/charts";
import { GRADES, BANDS } from "@/components/palette";
import { StudentResults, etrOk, type StudentRow } from "@/components/StudentResults";

export const dynamic = "force-dynamic";
export const metadata = { title: "Senarai pelajar" };

const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const PROGS = Object.keys(SHORT);
type Search = Record<keyof ListFilter, string | undefined>;

type General = {
  matric: string; name: string; class: string; aliran: string; label: string;
  pngs: string | null; pngs1: string | null; pngs2: string | null; pngk: string | null;
  grades: Record<string, string> | null; etr_ok: number; etr_n: number;
};

/**
 * "Tap for details": the students behind any number in the app.
 * With a subject (sub): one row per student with TOV source, TOV, Sasaran, PSPM in both semesters, skor and Sasaran status.
 * Without: PNGS / PNGK and every subject grade for the semester.
 */
export default async function StudentList({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const t = (hasT2 && sp.t !== "1" ? 2 : 1) as 1 | 2;
  const f = {
    p: pick(sp.p, PROGS), // one or several programs (comma-separated), e.g. from the Peperiksaan histogram
    aliran: /^[A-Z]\d{3}$/.test(sp.aliran ?? "") ? sp.aliran! : "",
    class: (sp.class ?? "").toUpperCase().slice(0, 12),
    sub: (sp.sub ?? "").toUpperCase().slice(0, 6),
    tov: GRADES.includes(sp.tov ?? "") ? sp.tov! : "",
    grade: GRADES.includes(sp.grade ?? "") ? sp.grade! : "",
    band: BANDS.includes(sp.band ?? "") ? sp.band! : "",
    etr: (sp.etr === "capai" || sp.etr === "belum" ? sp.etr : "") as "capai" | "belum" | "",
    bin: sp.bin !== undefined && PNGS_BINS[Number(sp.bin)] ? Number(sp.bin) : null,
    below: sp.below !== undefined && Number(sp.below) > 0 ? Math.min(4, Number(sp.below)) : null,
    staff: "",
  };
  // A lecturer filter only applies to lecturers this user may see by name
  let staffName = "", staffDropped = "";
  if (sp.staff) {
    const sc = staffScope(user, "st", 2);
    const [st] = await q<{ code: string; name: string }>(`select st.code, st.name from staff st where st.code = $1 and ${sc.sql}`, [sp.staff.toUpperCase(), ...sc.params]);
    if (st) { f.staff = st.code; staffName = st.name; } else staffDropped = sp.staff.toUpperCase();
  }
  // For a lecturer filtering by a class they do not teach this semester, say so plainly
  const teachesClass = unrestricted(user) || !f.class ? true : (await q(
    `select 1 from teaching where session = $1 and term = $2 and class = $3 and staff_id = $4 limit 1`, [session, t, f.class, user.id])).length > 0;

  // Shared WHERE over enrolment e / aliran a for the selected semester, plus this user's student scope
  const P: unknown[] = [session, t];
  const add = (v: unknown) => { P.push(v); return `$${P.length}`; };
  const scope = studentScope(user, P.length + 1); P.push(...scope.params);
  // Statistics cover everyone matching the filters; names and individual results only students in scope.
  const w = [`e.session = $1`, `e.term = $2`, "__SCOPE__"];
  const isLect = !unrestricted(user);
  // Individual results: only subjects this user may see (same viewer id parameter, $3)
  const rsV = resultScope(user, 3).sql;
  const rsX = resultScope(user, 3, { session: "x.session", matric: "x.matric", subject: "x.subject" }).sql;
  const scoped = (sql: string) => sql.replace("__SCOPE__", scope.sql).replace("__RSV__", rsV).replace("__RSX__", rsX);
  const unscoped = (sql: string) => sql.replace("__SCOPE__", "($3::int is null or true)").replace("__RSV__", "true").replace("__RSX__", "true");
  if (f.p) w.push(`a.label = any(string_to_array(${add(f.p)}, ','))`);
  if (f.aliran) w.push(`e.aliran = ${add(f.aliran)}`);
  if (f.class) w.push(`e.class = ${add(f.class)}`);

  let subjectRows: StudentRow[] = [], subjectAll: StudentRow[] = [];
  let general: General[] = [], generalAll: General[] = [];
  if (f.sub) {
    const s = add(f.sub);
    w.push(`v.subject = ${s}`, "__RSV__");
    if (f.staff) w.push(`exists (select 1 from teaching tc join staff x on x.id = tc.staff_id where tc.session = e.session and tc.term = e.term and tc.class = e.class and tc.subject = v.subject and x.code = ${add(f.staff)})`);
    if (f.tov) w.push(`v.tov_grade = ${add(f.tov)}`);
    if (f.grade) w.push(`v.grade = ${add(f.grade)}`);
    if (f.band) w.push(`v.band = ${add(f.band)}`);
    if (f.etr === "capai") w.push(`v.ng >= v.etr_ng`);
    if (f.etr === "belum") w.push(`v.ng < v.etr_ng`);
    const sql = `select v.matric, v.student_name, e.class, a.label aliran_label, v.subject, tv.source tov_src, tv.basis tov_basis,
              v.tov_grade tov, v.etr_grade etr, v.tov_ng, v.etr_ng, r1.grade g1, r2.grade g2, r1.ng ng1, r2.ng ng2
       from enrolment e join aliran a on a.code = e.aliran
       join v_result v on v.session = e.session and v.term = e.term and v.matric = e.matric
       left join v_result r1 on r1.session = v.session and r1.matric = v.matric and r1.subject = v.subject and r1.term = 1
       left join v_result r2 on r2.session = v.session and r2.matric = v.matric and r2.subject = v.subject and r2.term = 2
       left join v_tov tv on tv.session = v.session and tv.term = v.term and tv.matric = v.matric and tv.subject = v.subject
       where ${w.join(" and ")}
       order by e.class, a.label, v.student_name limit 1000`;
    [subjectRows, subjectAll] = await Promise.all([q<StudentRow>(scoped(sql), P), isLect ? q<StudentRow>(unscoped(sql), P) : Promise.resolve(null)])
      .then(([own, all]) => [own, all ?? own]);
  } else {
    if (f.staff) w.push(`exists (select 1 from teaching tc join staff x on x.id = tc.staff_id where tc.session = e.session and tc.term = e.term and tc.class = e.class and x.code = ${add(f.staff)})`);
    if (f.bin !== null) { const b = PNGS_BINS[f.bin]; w.push(`st.pngs >= ${add(b.lo)} and st.pngs < ${add(b.hi)}`); }
    if (f.below !== null) w.push(`st.pngs < ${add(f.below)}`);
    const sql = `select e.matric, s.name, e.class, e.aliran, a.label, st.pngs, s1.pngs pngs1, s2.pngs pngs2, st.pngk,
              g.grades, coalesce(g.etr_ok, 0)::int etr_ok, coalesce(g.etr_n, 0)::int etr_n
       from enrolment e join aliran a on a.code = e.aliran join student s on s.matric = e.matric
       left join student_term st on st.session = e.session and st.term = e.term and st.matric = e.matric
       left join student_term s1 on s1.session = e.session and s1.term = 1 and s1.matric = e.matric
       left join student_term s2 on s2.session = e.session and s2.term = 2 and s2.matric = e.matric
       left join (select x.matric, jsonb_object_agg(x.subject, x.grade) grades, count(*) filter (where x.ng >= x.etr_ng) etr_ok, count(x.etr_ng) etr_n
                  from v_result x where x.session = $1 and x.term = $2 and __RSX__ group by x.matric) g on g.matric = e.matric
       where ${w.join(" and ")}
       order by e.class, a.label, s.name limit 1000`;
    [general, generalAll] = await Promise.all([q<General>(scoped(sql), P), isLect ? q<General>(unscoped(sql), P) : Promise.resolve(null)])
      .then(([own, all]) => [own, all ?? own]);
  }

  // Title and removable filter chips
  const termName = t === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";
  const base: ListFilter = { session, t, p: f.p, aliran: f.aliran, class: f.class, sub: f.sub, staff: f.staff, tov: f.tov, grade: f.grade, band: f.band, etr: f.etr || undefined, bin: f.bin ?? undefined, below: f.below ?? undefined };
  const chips: { label: string; drop: Partial<ListFilter> }[] = [
    f.sub && { label: `Subjek ${f.sub}`, drop: { sub: "", tov: "", grade: "", band: "", etr: undefined } },
    f.p && { label: named(f.p, (x) => SHORT[x]), drop: { p: "" } },
    f.aliran && { label: `Aliran ${f.aliran}`, drop: { aliran: "" } },
    f.class && { label: `Kelas ${f.class}`, drop: { class: "" } },
    f.staff && { label: `${f.staff} · ${staffName}`, drop: { staff: "" } },
    f.tov && { label: `TOV ${f.tov}`, drop: { tov: "" } },
    f.grade && { label: `PSPM ${f.grade}`, drop: { grade: "" } },
    f.band && { label: `Band ${f.band}`, drop: { band: "" } },
    f.etr && { label: f.etr === "capai" ? "Capai sasaran" : "Tidak capai sasaran", drop: { etr: undefined } },
    f.bin !== null && { label: `PNGS ${PNGS_BINS[f.bin].label}`, drop: { bin: undefined } },
    f.below !== null && { label: `PNGS < ${f.below.toFixed(2)}`, drop: { below: undefined } },
  ].filter(Boolean) as { label: string; drop: Partial<ListFilter> }[];
  const n = f.sub ? subjectRows.length : general.length;
  const nAll = f.sub ? subjectAll.length : generalAll.length;
  // Very small groups could reveal an individual's result, so their statistics stay hidden too
  const MIN_GROUP = 5;
  const statsHidden = isLect && nAll > 0 && nAll < MIN_GROUP && n < nAll;
  const title = chips.length ? chips.map((c) => c.label).join(" · ") : "Semua pelajar";

  // General mode: subject columns in order of how many listed students take them
  const subjCount = new Map<string, number>();
  for (const g of general) for (const s of Object.keys(g.grades ?? {})) subjCount.set(s, (subjCount.get(s) ?? 0) + 1);
  const subjCols = [...subjCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s);
  const DARK = new Set(["A", "A-", "B+"]);
  const gradeCell = (g?: string) => (g ? <span className="font-semibold" style={{ color: DARK.has(g) ? "#1b2266" : g.startsWith("B") ? "#3b47b0" : "#b51c22" }}>{g}</span> : <span className="text-muted">—</span>);

  // Subject-mode summary
  const etrN = subjectAll.filter((r) => etrOk(r, t) !== null).length, etrYes = subjectAll.filter((r) => etrOk(r, t)).length;
  const ngs = subjectAll.map((r) => (t === 1 ? r.ng1 : r.ng2)).filter((x): x is string => x !== null).map(Number);
  const meanNg = ngs.length ? ngs.reduce((a, b) => a + b, 0) / ngs.length : null;
  const gp = generalAll.map((g) => g.pngs).filter((x): x is string => x !== null).map(Number);
  const meanPngs = gp.length ? gp.reduce((a, b) => a + b, 0) / gp.length : null;

  return (
    <>
      <PrintHeader title="Senarai pelajar" sub={`Sesi ${session} · ${termName} · ${title}`} />
      <div className="no-print mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs text-muted">Senarai pelajar · Sesi {session}</p>
          <h1 className="text-xl font-bold leading-snug text-navy-900 sm:text-2xl">{title}</h1>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm sm:inline-grid">
            {([1, 2] as const).map((x) => (x === 2 && !hasT2 ? null : (
              <Link key={x} href={listHref({ ...base, t: x })} scroll={false}
                className={`rounded-lg px-3 py-1.5 text-center font-medium ${x === t ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`}>{x === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV"}</Link>
            )))}
          </div>
          <PrintButton ghost label="Download senarai" className="min-h-9 py-1.5" />
        </div>
      </div>

      {chips.length > 0 && (
        <div className="no-print mb-4 flex flex-wrap gap-2">
          {chips.map((c) => (
            <Link key={c.label} href={listHref({ ...base, ...c.drop })} className="chip gap-1.5 bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50" title="Buang penapis ini">
              {c.label}<span aria-hidden className="text-muted">✕</span>
            </Link>
          ))}
        </div>
      )}

      {isLect && (statsHidden || n < nAll || staffDropped) && (
        <ScopeNote className="mb-4">
          {statsHidden
            ? <>Kumpulan terlalu kecil (bawah {MIN_GROUP} pelajar), jadi statistik tidak dipaparkan.</>
            : !teachesClass
            ? <>Anda tidak mengajar kelas <b>{f.class}</b>, jadi nama pelajar tidak dipaparkan.</>
            : n === 0
            ? <>Tiada pelajar anda dalam kumpulan ini, jadi nama pelajar tidak dipaparkan.</>
            : n < nAll
            ? <>Nama dipaparkan untuk {n} pelajar anda sahaja.</>
            : null}
          {staffDropped && <> Penapis pensyarah {staffDropped} tidak digunakan.</>}
        </ScopeNote>
      )}
      {!isLect && staffDropped && <ScopeNote className="mb-4">Penapis pensyarah {staffDropped} tidak digunakan kerana di luar skop anda.</ScopeNote>}

      {!statsHidden && <div className="mb-4 grid grid-cols-3 gap-3">
        <div className="stat"><p className="stat-label">Pelajar</p><p className="stat-value">{nAll}</p></div>
        {f.sub ? (
          <>
            <div className="stat"><p className="stat-label">Min NG {f.sub}</p><p className="stat-value">{fmt.n2(meanNg)}</p></div>
            <div className="stat"><p className="stat-label">Capai sasaran</p><p className="stat-value">{etrN ? `${Math.round((100 * etrYes) / etrN)}%` : "—"}</p><p className="stat-sub">{etrYes} / {etrN}</p></div>
          </>
        ) : (
          <>
            <div className="stat"><p className="stat-label">Min PNGS</p><p className="stat-value">{fmt.n2(meanPngs)}</p></div>
            <div className="stat"><p className="stat-label">PNGS 4.00</p><p className="stat-value">{gp.filter((x) => x >= 4).length}</p></div>
          </>
        )}
      </div>}

      {!n ? (nAll && isLect ? null : <Empty>Tiada pelajar untuk pilihan ini. Cuba semester lain, atau buang satu penapis.</Empty>) : f.sub ? (
        <Card title={`Keputusan ${f.sub}`} hint={`Lonjakan dan status sasaran berdasarkan ${termName}. Min NG = min NG PSPM yang ada.`}>
          <StudentResults rows={subjectRows} session={session} term={t} />
        </Card>
      ) : (
        <Card title="Keputusan pelajar" hint={`PNGS dan gred subjek ${termName}. Tekan nama untuk profil penuh.`}>
          <div className="hidden overflow-x-auto md:block print:block">
            <table className="tbl text-sm">
              <thead>
                <tr>
                  <th className="w-8">#</th><th>Pelajar</th><th>Kelas</th>
                  <th className="num">PNGS I</th><th className="num">PNGS II</th><th className="num">PNGK</th>
                  {subjCols.map((s) => <th key={s} className="text-center"><Link href={listHref({ ...base, sub: s })} className="hover:underline">{s}</Link></th>)}
                  <th className="num">Capai sasaran</th>
                </tr>
              </thead>
              <tbody>
                {general.map((g, i) => (
                  <tr key={g.matric}>
                    <td className="text-xs text-muted tabular-nums">{i + 1}</td>
                    <td><Link href={`/students/${g.matric}?session=${encodeURIComponent(session)}`} className="font-medium text-navy-900 hover:underline">{g.name}</Link>
                      <span className="block text-xs text-muted">{g.matric}</span></td>
                    <td className="whitespace-nowrap text-xs">{g.class} · {SHORT[g.label]}<span className="block text-muted">{g.aliran}</span></td>
                    <td className="num">{fmt.n2(g.pngs1)}</td><td className="num">{fmt.n2(g.pngs2)}</td><td className="num font-semibold">{fmt.n2(g.pngk)}</td>
                    {subjCols.map((s) => <td key={s} className="text-center">{gradeCell(g.grades?.[s])}</td>)}
                    <td className="num text-xs">{g.etr_n ? `${g.etr_ok}/${g.etr_n}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="-mx-5 divide-y divide-line md:hidden print:hidden">
            {general.map((g) => (
              <Link key={g.matric} href={`/students/${g.matric}?session=${encodeURIComponent(session)}`} className="block px-5 py-3 active:bg-navy-50">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium leading-snug text-navy-900">{g.name}</p>
                  <p className="text-lg font-bold tabular-nums text-navy-900">{fmt.n2(g.pngs)}</p>
                </div>
                <p className="mt-0.5 text-xs text-muted">{g.class} · {SHORT[g.label]} · {g.aliran} · PNGK {fmt.n2(g.pngk)} · capai sasaran {g.etr_ok}/{g.etr_n}</p>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {Object.entries(g.grades ?? {}).sort().map(([s, gr]) => <span key={s}><span className="text-muted">{s}</span> {gradeCell(gr)}</span>)}
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
      {nAll === 1000 && <p className="mt-3 text-xs text-muted">Dipaparkan 1000 pelajar pertama. Tambah penapis untuk senarai lebih kecil.</p>}
    </>
  );
}
