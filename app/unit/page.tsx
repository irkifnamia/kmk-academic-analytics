import Link from "next/link";
import { requireUser, currentSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { PNGS_BINS } from "@/lib/students";
import {
  unitChoices, unitSubjects, loadUnit, loadStudents, findings, parseStudentFilter, EXAM_LABEL, GRADE_GROUPS, RULES,
  type Exam, type Scope, type Finding, type StudentFilter,
} from "@/lib/unit";
import { PageHeader, Stat, Card, Empty, Filters, Restricted, fmt } from "@/components/ui";
import { GradeSpread } from "@/components/charts";
import { GRADES, GRADE_COLOR, BANDS } from "@/components/palette";

export const dynamic = "force-dynamic";
export const metadata = { title: "Unit" };

type Search = Record<string, string | undefined>;
const EXAMS: Exam[] = ["d1", "d2", "pspm"];
const LIGHT = new Set(["B+", "B", "B-"]);
const SHOW = 200;
const SHOW_FINDINGS = 6;

function GradeChip({ g }: { g: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return <span className="inline-grid h-6 min-w-8 place-items-center rounded-md px-1.5 text-xs font-bold"
    style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: LIGHT.has(g) ? "#1a1f3d" : "#fff" }}>{g}</span>;
}

const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export default async function UnitPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const units = await unitChoices(user);
  if (!units.length)
    return <Restricted title="Halaman unit" back={{ href: "/", label: "Kembali ke Ringkasan" }}>
      Halaman ini untuk ahli unit. Akaun anda belum didaftarkan kepada mana-mana unit. Hubungi admin.
    </Restricted>;

  const unit = units.includes(sp.u ?? "") ? sp.u! : user.unit && units.includes(user.unit) ? user.unit : units[0];
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const exam: Exam = EXAMS.includes(sp.ex as Exam) ? (sp.ex as Exam) : "pspm";
  const unitSubs = await unitSubjects(unit);
  const scope: Scope = {
    session, term, unit,
    sis: SISTEM_ORDER.includes(sp.sis ?? "") ? sp.sis! : "",
    sub: unitSubs.includes(sp.sub ?? "") ? sp.sub! : "", jur: JURUSAN_ORDER.includes(sp.jur ?? "") ? sp.jur! : "",
  };
  const f = parseStudentFilter(sp);
  const [{ kpi, kmk, groups, classes, trend, subjects }, students] = await Promise.all([
    loadUnit(exam, scope), loadStudents(exam, scope, f, SHOW),
  ]);

  const label = (s: string, sis: string, j?: string) => [s, SISTEM[sis] ?? sis, j ? jur(j) : ""].filter(Boolean).join(" · ");
  const found = findings(exam, groups, classes, trend, label);
  const pos = found.filter((x) => x.kind === "pos");
  const neg = found.filter((x) => x.kind === "neg");

  const page = { session, t: String(term), ex: exam, u: unit, sis: scope.sis, sub: scope.sub, jur: scope.jur };
  const href = (p: Record<string, string | undefined> = {}, hash = "") => {
    const all = { ...page, ...p } as Record<string, string | undefined>;
    const qs = new URLSearchParams(Object.entries(all).filter(([, v]) => v) as [string, string][]);
    return `/unit?${qs}${hash}`;
  };
  const listOf = (x: Finding) => href({ sis: x.list.sis, sub: x.list.sub, jur: x.list.jur ?? "", kelas: x.list.kelas, gred: x.list.gred, st: x.list.st }, "#pelajar");
  const stuParams = { ...page, kelas: f.kelas, gred: f.gred, st: f.st, band: f.band, pngs: f.pngs };
  const dl = (format: string) => `/api/unit/pelajar?${new URLSearchParams(Object.entries({ ...stuParams, format }).filter(([, v]) => v) as [string, string][])}`;

  const ex = EXAM_LABEL[exam];
  const isP = exam === "pspm";
  const vsBm = kpi.bmkpm === null || kpi.ng === null ? null : Number(kpi.ng) - Number(kpi.bmkpm);
  const sisOptions = SISTEM_ORDER.filter((s) => groups.some((g) => g.aliran_label === s) || s === scope.sis);
  const jurOptions = JURUSAN_ORDER;

  // Trend rows: one per subject × sistem
  const tKey = (t: { subject: string; aliran_label: string }) => `${t.subject}~${t.aliran_label}`;
  const tKeys = [...new Set(trend.map(tKey))].sort((a, b) => {
    const [sa, la] = a.split("~"), [sb, lb] = b.split("~");
    return sa.localeCompare(sb) || SISTEM_ORDER.indexOf(la) - SISTEM_ORDER.indexOf(lb);
  });
  const tv = (k: string, st: Exam) => trend.find((t) => tKey(t) === k && t.stage === st);

  return (
    <>
      <PageHeader title={`Unit ${title(unit)}`}
        sub={<>Prestasi subjek {subjects.join(", ")} mengikut sistem, jurusan, kelas dan pelajar. Tiada nama pensyarah dipaparkan.</>}>
        <Filters>
          {units.length > 1 && <select name="u" defaultValue={unit} className="input">{units.map((x) => <option key={x} value={x}>{title(x)}</option>)}</select>}
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">Sem I / III</option>{hasT2 && <option value="2">Sem II / IV</option>}
          </select>
          <select name="ex" defaultValue={exam} className="input">{EXAMS.map((e) => <option key={e} value={e}>{EXAM_LABEL[e]}</option>)}</select>
          <select name="sub" defaultValue={scope.sub} className="input"><option value="">Semua subjek</option>{subjects.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="sis" defaultValue={scope.sis} className="input"><option value="">Semua sistem</option>{sisOptions.map((s) => <option key={s} value={s}>{SISTEM[s]}</option>)}</select>
          <select name="jur" defaultValue={scope.jur} className="input"><option value="">Semua jurusan</option>{jurOptions.map((j) => <option key={j} value={j}>{jur(j)}</option>)}</select>
        </Filters>
      </PageHeader>

      {!kpi.n ? <Empty>Tiada keputusan {ex} untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Pelajar" value={kpi.students} sub={`${kpi.n} keputusan subjek`} />
            <Stat label="Min NG" value={fmt.n2(kpi.ng)} tone={vsBm !== null && vsBm < 0 ? "neg" : undefined}
              sub={isP && vsBm !== null ? `${fmt.sign(vsBm)} berbanding BMKPM` : ex} />
            <Stat label="Capai sasaran" value={fmt.pct(kpi.pct_etr)} sub={`KMK ${fmt.pct(kmk.pct_etr)}`} />
            <Stat label="Lonjakan min" value={fmt.sign(kpi.score)} tone={Number(kpi.score) < 0 ? "neg" : undefined} sub={`KMK ${fmt.sign(kmk.score)}`} />
            <Stat label="A dan A-" value={fmt.pct(kpi.pct_am)} sub="NG ≥ 3.67" />
            <Stat label="C- ke bawah" value={fmt.pct(kpi.pct_fail)} tone={Number(kpi.pct_fail) >= RULES.fail ? "neg" : undefined}
              sub={kpi.no_tov ? `${kpi.no_tov} tiada TOV` : "semua ada TOV"} />
          </div>

          {/* Strengths and problems, detected from the figures below */}
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <FindingList kind="neg" items={neg} listOf={listOf} />
            <FindingList kind="pos" items={pos} listOf={listOf} />
          </div>
          <details className="mt-3 text-sm text-muted">
            <summary className="cursor-pointer font-medium text-navy-700">Cara kekuatan dan isu dikesan</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Dinilai bagi setiap subjek × sistem × jurusan dan setiap kelas yang ada sekurang-kurangnya 10 pelajar.</li>
              {isP && <li>Min NG berbeza ≥ {RULES.bmkpm.toFixed(2)} daripada min BMKPM subjek dan sistem yang sama.</li>}
              <li>Lonjakan min ≥ +{RULES.lonjakanHigh.toFixed(2)} (band Cemerlang) dikira kekuatan; lonjakan min negatif dikira isu.</li>
              <li>Capai sasaran ≥ {RULES.etrHigh}% dikira kekuatan; bawah {RULES.etrLow}% dikira isu.</li>
              <li>Gred C- ke bawah ≥ {RULES.fail}% pelajar dikira isu.</li>
              <li>Kelas: lonjakan berbeza ≥ {RULES.classGap.toFixed(2)} daripada lonjakan min KMK bagi subjek dan sistem yang sama.</li>
              {exam !== "d1" && <li>Min NG naik atau turun ≥ {RULES.trend.toFixed(2)} berbanding {exam === "pspm" ? "Diagnostik 2" : "Diagnostik 1"} semester yang sama.</li>}
              <li>Senarai disusun ikut sejauh mana angka melepasi had. Tekan item untuk senarai pelajarnya.</li>
            </ul>
          </details>

          <Card title={`Prestasi mengikut subjek, sistem dan jurusan · ${ex}`} className="mt-6"
            hint={`Tekan baris untuk tapis seluruh halaman.${isP ? " vs BMKPM = min NG tolak min nasional subjek dan sistem yang sama." : ""}`}>
            <div className="grid gap-6">
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Subjek</th><th>Sistem</th><th>Jurusan</th><th className="num">Pelajar</th><th className="num">Min NG</th>
                    {isP && <th className="num">vs BMKPM</th>}<th className="num">A, A-</th><th className="num">Capai sasaran</th><th className="num">Lonjakan</th><th className="num">C- ke bawah</th></tr></thead>
                  <tbody>{groups.map((g) => {
                    const d = g.bmkpm === null ? null : Number(g.ng) - Number(g.bmkpm);
                    const on = scope.sub === g.subject && scope.sis === g.aliran_label && scope.jur === g.jurusan;
                    return (
                      <tr key={g.subject + g.aliran_label + g.jurusan} className={on ? "bg-navy-50" : ""}>
                        <td><Link href={href({ sub: g.subject, sis: g.aliran_label, jur: g.jurusan })} className="font-semibold text-navy-700 hover:underline">{g.subject}</Link></td>
                        <td className="whitespace-nowrap text-muted">{SISTEM[g.aliran_label]}</td><td>{jur(g.jurusan)}</td>
                        <td className="num">{g.n}</td><td className="num font-semibold">{fmt.n2(g.ng)}</td>
                        {isP && <td className={`num ${fmt.tone(d)}`}>{fmt.sign(d)}</td>}
                        <td className="num">{fmt.n0(g.pct_am)}%</td>
                        <td className={`num ${g.pct_etr === null ? "" : Number(g.pct_etr) >= RULES.etrHigh ? "pos font-semibold" : Number(g.pct_etr) < RULES.etrLow ? "neg font-semibold" : ""}`}>{g.pct_etr === null ? "—" : `${fmt.n0(g.pct_etr)}%`}</td>
                        <td className={`num ${fmt.tone(g.score)}`}>{fmt.sign(g.score)}</td>
                        <td className={`num ${Number(g.pct_fail) >= RULES.fail ? "neg font-semibold" : ""}`}>{fmt.n0(g.pct_fail)}%</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
              <div className="max-w-3xl">
                <p className="mb-2 text-xs font-medium text-muted">Taburan gred {ex}</p>
                <GradeSpread labelWidth={132} rows={groups.map((g) => ({ label: label(g.subject, g.aliran_label, g.jurusan), total: g.n, counts: g.grades ?? {} }))} />
              </div>
            </div>
          </Card>

          <Card title="Trend semester: Diagnostik 1 → Diagnostik 2 → PSPM" className="mt-6"
            hint={`Min NG dan % capai sasaran bagi Sem ${term === 1 ? "I / III" : "II / IV"}. Perubahan = ujian terkini tolak ujian sebelumnya.`}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Subjek · sistem</th>{EXAMS.map((e) => <th key={e} className="num">{EXAM_LABEL[e]}</th>)}<th className="num">Perubahan</th></tr></thead>
                <tbody>{tKeys.map((k) => {
                  const [s, sis] = k.split("~");
                  const pts = EXAMS.map((e) => tv(k, e));
                  const have = pts.filter((p) => p && p.ng !== null);
                  const ch = have.length >= 2 ? Number(have[have.length - 1]!.ng) - Number(have[have.length - 2]!.ng) : null;
                  return (
                    <tr key={k}>
                      <td className="whitespace-nowrap"><span className="font-semibold text-navy-900">{s}</span> <span className="text-muted">{SISTEM[sis]}</span></td>
                      {pts.map((p, i) => (
                        <td key={i} className={`num ${EXAMS[i] === exam ? "bg-navy-50" : ""}`}>
                          {p ? <><span className="font-semibold">{fmt.n2(p.ng)}</span><span className="block text-[11px] text-muted">{fmt.n0(p.pct_etr)}% capai</span></> : "—"}
                        </td>
                      ))}
                      <td className={`num ${fmt.tone(ch)}`}>{fmt.sign(ch)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </Card>

          <Card title={`Kelas · ${ex}`} className="mt-6"
            hint="Disusun ikut lonjakan dalam setiap subjek. vs KMK = lonjakan kelas tolak lonjakan min KMK bagi subjek dan sistem yang sama. Tekan kelas untuk senarai pelajarnya.">
            <div className="hidden max-h-[36rem] overflow-auto md:block">
              <table className="tbl">
                <thead className="sticky top-0 bg-white"><tr><th>Subjek</th><th>Kelas</th><th>Sistem</th><th>Jurusan</th><th className="num">Pelajar</th><th className="num">Min NG</th><th className="num">Capai sasaran</th><th className="num">Lonjakan</th><th className="num">vs KMK</th></tr></thead>
                <tbody>{classes.map((c) => {
                  const d = c.score === null || c.mean === null ? null : Number(c.score) - Number(c.mean);
                  return (
                    <tr key={c.subject + c.class}>
                      <td className="font-semibold text-navy-900">{c.subject}</td>
                      <td><Link href={href({ sub: c.subject, sis: c.aliran_label, kelas: c.class }, "#pelajar")} className="font-semibold text-navy-700 hover:underline">{c.class}</Link></td>
                      <td className="whitespace-nowrap text-muted">{SISTEM[c.aliran_label]}</td><td>{jur(c.jurusan)}</td>
                      <td className="num">{c.n}</td><td className="num">{fmt.n2(c.ng)}</td><td className="num">{c.pct_etr === null ? "—" : `${fmt.n0(c.pct_etr)}%`}</td>
                      <td className="num font-semibold">{fmt.sign(c.score)}</td>
                      <td className={`num ${d !== null && Math.abs(d) >= RULES.classGap ? fmt.tone(d) : ""}`}>{fmt.sign(d)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <div className="-mx-5 max-h-[32rem] divide-y divide-line overflow-auto md:hidden">
              {classes.map((c) => {
                const d = c.score === null || c.mean === null ? null : Number(c.score) - Number(c.mean);
                return (
                  <Link key={c.subject + c.class} href={href({ sub: c.subject, sis: c.aliran_label, kelas: c.class }, "#pelajar")} className="flex items-center gap-3 px-5 py-3 active:bg-navy-50">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-navy-900">{c.class} <span className="text-xs font-normal text-muted">{c.subject} · {SISTEM[c.aliran_label]} · {jur(c.jurusan)}</span></p>
                      <p className="text-xs text-muted">{c.n} pelajar · NG {fmt.n2(c.ng)} · capai {fmt.n0(c.pct_etr)}%</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold">{fmt.sign(c.score)}</p>
                      <p className={`text-xs ${d !== null && Math.abs(d) >= RULES.classGap ? fmt.tone(d) : "text-muted"}`}>{fmt.sign(d)} KMK</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        </>
      )}

      <section id="pelajar" className="mt-6 scroll-mt-4">
        <Card title="Senarai pelajar"
          hint={`Satu baris bagi setiap pelajar × subjek, ikut penapis di atas halaman dan di bawah. Lonjakan dan band ikut ${ex}. Muat turun untuk masukkan pelajar ke program.`}
          action={<div className="flex shrink-0 gap-2">
            <a href={dl("xlsx")} className="btn !min-h-9 !px-3 text-xs">Excel</a>
            <a href={dl("csv")} className="btn-ghost !min-h-9 !px-3 text-xs">CSV</a>
          </div>}>
          <StudentForm page={page} f={f} classes={[...new Set(classes.map((c) => c.class))].sort()} />
          <p className="mt-4 text-sm text-muted"><span className="font-semibold text-navy-900">{students.total}</span> baris
            {students.total > SHOW ? `, ${SHOW} pertama dipaparkan. Muat turun untuk senarai penuh.` : "."}</p>
          {students.rows.length > 0 && (
            <div className="mt-3 max-h-[40rem] overflow-auto">
              <table className="tbl text-xs">
                <thead className="sticky top-0 z-10 bg-white"><tr>
                  <th>No. matrik</th><th>Nama</th><th>Kelas</th><th>Subjek</th><th>Jurusan</th><th className="text-center">TOV</th><th className="text-center">Sasaran</th>
                  {EXAMS.map((e) => <th key={e} className={`text-center ${e === exam ? "bg-navy-50" : ""}`}>{e === "pspm" ? "PSPM" : e.toUpperCase()}</th>)}
                  <th className="num">Lonjakan</th><th className="text-center">Band</th><th className="num">PNGS</th></tr></thead>
                <tbody>{students.rows.map((r) => (
                  <tr key={r.matric + r.subject}>
                    <td className="whitespace-nowrap tabular-nums text-muted">{r.matric}</td>
                    <td className="min-w-48">{r.student_name}</td><td className="whitespace-nowrap">{r.class}</td>
                    <td className="whitespace-nowrap"><span className="font-semibold">{r.subject}</span> <span className="text-muted">{SISTEM[r.aliran_label]}</span></td>
                    <td>{jur(r.jurusan)}</td>
                    <td className="text-center">{r.tov_grade ? <GradeChip g={r.tov_grade} /> : <span className="text-[11px] text-muted">Tiada TOV</span>}</td>
                    <td className="text-center"><GradeChip g={r.etr_grade} /></td>
                    {[r.d1, r.d2, r.pspm].map((g, i) => <td key={i} className={`text-center ${EXAMS[i] === exam ? "bg-navy-50" : ""}`}><GradeChip g={g} /></td>)}
                    <td className={`num ${fmt.tone(r.score)}`}>{fmt.sign(r.score)}</td>
                    <td className="text-center">{r.band ?? "—"}</td>
                    <td className="num">{fmt.n2(r.pngs)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </>
  );
}

function FindingList({ kind, items, listOf }: { kind: "pos" | "neg"; items: Finding[]; listOf: (x: Finding) => string }) {
  const neg = kind === "neg";
  const Item = ({ x }: { x: Finding }) => (
    <li>
      <Link href={listOf(x)} className="flex items-start gap-3 px-5 py-3 hover:bg-navy-50">
        <span className={`mt-1 h-8 w-1 shrink-0 rounded-full ${neg ? "bg-kred-600" : "bg-navy-700"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-navy-900">{x.title}</span>
          <span className="block text-xs text-muted">{x.text}</span>
        </span>
        <span className={`shrink-0 text-sm font-bold tabular-nums ${neg ? "neg" : "pos"}`}>{x.value}</span>
      </Link>
    </li>
  );
  return (
    <Card title={neg ? `Perlu perhatian (${items.length})` : `Kekuatan (${items.length})`}
      hint={neg ? "Kumpulan dan kelas yang paling jauh di bawah had. Tekan untuk senarai pelajar." : "Kumpulan dan kelas yang paling menonjol."}>
      {!items.length ? <p className="text-sm text-muted">{neg ? "Tiada isu dikesan untuk pilihan ini." : "Tiada kekuatan menonjol dikesan untuk pilihan ini."}</p> : (
        <>
          <ul className="-mx-5 divide-y divide-line">{items.slice(0, SHOW_FINDINGS).map((x, i) => <Item key={i} x={x} />)}</ul>
          {items.length > SHOW_FINDINGS && (
            <details className="-mx-5 border-t border-line">
              <summary className="cursor-pointer px-5 py-2.5 text-sm font-medium text-navy-700">Lihat {items.length - SHOW_FINDINGS} lagi</summary>
              <ul className="divide-y divide-line">{items.slice(SHOW_FINDINGS).map((x, i) => <Item key={i} x={x} />)}</ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}

function StudentForm({ page, f, classes }: { page: Record<string, string>; f: StudentFilter; classes: string[] }) {
  return (
    <form action="/unit#pelajar" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:[&>select]:w-auto">
      {Object.entries(page).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name="kelas" defaultValue={f.kelas} className="input"><option value="">Semua kelas</option>{classes.map((c) => <option key={c}>{c}</option>)}</select>
      <select name="gred" defaultValue={f.gred} className="input">
        <option value="">Semua gred</option>
        {Object.entries(GRADE_GROUPS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
        {GRADES.map((g) => <option key={g} value={g}>Gred {g}</option>)}
      </select>
      <select name="st" defaultValue={f.st} className="input">
        <option value="">Semua status sasaran</option><option value="capai">Capai sasaran</option><option value="belum">Belum capai sasaran</option><option value="tiada">Tiada TOV</option>
      </select>
      <select name="band" defaultValue={f.band} className="input"><option value="">Semua band</option>{BANDS.map((b) => <option key={b} value={b}>Band {b}</option>)}</select>
      <select name="pngs" defaultValue={f.pngs} className="input"><option value="">Semua PNGS</option>{PNGS_BINS.map((b, i) => <option key={i} value={i}>PNGS {b.label}</option>)}</select>
      <button className="btn !min-h-10">Tapis</button>
      {(f.kelas || f.gred || f.st || f.band || f.pngs) && <a href={`/unit?${new URLSearchParams(Object.entries(page).filter(([, v]) => v) as [string, string][])}#pelajar`} className="btn-ghost">Kosongkan</a>}
    </form>
  );
}
