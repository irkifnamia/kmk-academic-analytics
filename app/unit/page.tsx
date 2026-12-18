import { redirect } from "next/navigation";
import { Fragment } from "react";
import RankTabs from "@/components/RankTabs";
import Link from "next/link";
import { requireUser, pageSession, seesStaff } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { SISTEM, SISTEM_ORDER, JURUSAN_ORDER, jur } from "@/lib/awards";
import { PNGS_BINS, unrestricted } from "@/lib/students";
import {
  unitChoices, unitSubjects, loadUnit, loadStudents, parseStudentFilter, hasStudentFilter, rankWithin, podium, GRADE_GROUPS,
  GAB, ST_LABEL, comboOptions, type Scope, type StudentFilter, type JourneyRow, type StudentRow, type PodiumRow,
} from "@/lib/unit";
import { pick, named } from "@/lib/multi";
import { PageHeader, Stat, Card, Empty, Filters, MultiSelect, Restricted, JumpNav, KekalCell, kekalText, fmt } from "@/components/ui";
import type { Opt } from "@/components/MultiSelect";
import { TrendLines, LonjakanKekal } from "@/components/charts";
import { MeanChart } from "@/components/MeanChart";
import { GRADES, GRADE_COLOR, BANDS } from "@/components/palette";

export const dynamic = "force-dynamic";
export const metadata = { title: "Unit" };

type Search = Record<string, string | string[] | undefined>;
const LIGHT = new Set(["B+", "B", "B-"]);
const SHOW = 50;

function GradeChip({ g, mark }: { g: string | null; mark?: string | null }) {
  if (!g) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-grid h-6 min-w-8 place-items-center rounded-md px-1.5 text-xs font-bold"
        style={{ background: GRADE_COLOR[g] ?? "#e2e5ef", color: LIGHT.has(g) ? "#1a1f3d" : "#fff" }}>{g}</span>
      {mark != null && <span className="text-[11px] tabular-nums text-muted">{fmt.n0(mark)}</span>}
    </span>
  );
}

/** Grade combination of the student's four subjects: category (4A, 3A near miss, others), with the full combination when the viewer may see it. */
function Gab({ r, basis }: { r: StudentRow; basis: "pspm" | "tov" }) {
  const g = basis === "pspm" ? r.gab_pspm : r.gab_tov;
  const combo = basis === "pspm" ? r.combo_pspm : r.combo_tov;
  if (!g) return <span className="text-muted">—</span>;
  // Other combinations show only the grades themselves; hidden when the viewer can't see all four subjects
  if (g === "lain") return combo
    ? <span className="whitespace-nowrap rounded-md bg-navy-50 px-1.5 py-0.5 text-[11px] font-bold text-navy-800">{combo}</span>
    : <span className="text-muted" title="Gabungan penuh dipaparkan hanya jika anda boleh melihat keempat-empat subjek pelajar ini">—</span>;
  // 4A in navy; 3A in yellow, showing the combination itself (3A 1A-, 3A 1B …) when the viewer may see it
  const tone = g === "4a" ? "bg-navy-900 text-white" : "bg-kgold text-navy-950";
  return <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tone}`}>{g === "4a" ? GAB[g] : combo ?? GAB[g]}</span>;
}

const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export default async function UnitPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!seesStaff(user)) redirect("/");   // Akses Pelajar: no lecturer or unit pages
  const sp = await searchParams;
  const units = await unitChoices(user);
  if (!units.length)
    return <Restricted title="Halaman unit" back={{ href: "/", label: "Kembali ke Ringkasan" }}>
      Halaman ini untuk ahli unit. Akaun anda belum didaftarkan kepada mana-mana unit. Hubungi admin.
    </Restricted>;

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const unit = units.includes(one(sp.u) ?? "") ? one(sp.u)! : user.unit && units.includes(user.unit) ? user.unit : units[0];
  const session = await pageSession(one(sp.session));
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && one(sp.t) !== "1" ? 2 : 1;
  const subjects = await unitSubjects(unit);
  const scope: Scope = {
    session, term, unit,
    sis: pick(sp.sis, SISTEM_ORDER), sub: pick(sp.sub, subjects), jur: pick(sp.jur, JURUSAN_ORDER),
  };
  const f = parseStudentFilter(sp);
  const [d, students, combos] = await Promise.all([loadUnit(scope, user), loadStudents(scope, f, user, SHOW), comboOptions(session, term)]);
  const { kpi, kmk, roster } = d;

  const page = { session, t: String(term), u: unit, sis: scope.sis, sub: scope.sub, jur: scope.jur };
  const clean = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]);
  const classHref = (c: { class: string; subject: string; aliran_label: string }) => `/unit?${clean({ ...page, sub: c.subject, sis: c.aliran_label, kelas: c.class })}#pelajar`;
  const dl = (format: string) => `/api/unit/pelajar?${clean({ ...page, ...f, format })}`;

  const hasP = kpi.n > 0;
  const vsBm = !hasP || kpi.bmkpm === null || kpi.ng === null ? null : Number(kpi.ng) - Number(kpi.bmkpm);
  const Big = ({ v }: { v: React.ReactNode }) => <>{hasP ? v : "—"}<span className="ml-1.5 text-xs font-semibold text-muted">PSPM</span></>;
  const sem = term === 1 ? "Sem I / III" : "Sem II / IV";
  /** What the podium covers, e.g. "SM · SDS · Sem II / IV" */
  const podScope = [scope.sub ? named(scope.sub) : `Semua subjek (${subjects.join(", ")})`, named(scope.sis, (x) => SISTEM[x]), named(scope.jur, jur), sem].filter(Boolean).join(" · ");

  const pspm = rankWithin(d.pspmClasses, (r) => (r.ng === null ? null : Number(r.ng)));
  const tov = rankWithin(d.tovClasses, (r) => (r.ng === null ? null : Number(r.ng)));
  const lp = rankWithin(d.lecPspm, (r) => (r.ng === null ? null : Number(r.ng)));
  const lt = rankWithin(d.lecTov, (r) => (r.ng === null ? null : Number(r.ng)));
  // Diagnostik 3 shows only once its marks exist
  const hasD3 = d.d3.n > 0;
  const diags = hasD3 ? [d.d1, d.d2, d.d3] : [d.d1, d.d2];
  // Same P1, P2 … numbering as the PSPM lecturer table
  let hid = 0;
  const pName = new Map(lp.map((r) => [r.subject + r.id, r.visible ? `${r.code} · ${r.name}` : `P${++hid}`]));
  const lkPoints = lp.filter((r) => r.tova > 0 && r.score !== null).map((r) => ({
    key: r.subject + r.id, label: pName.get(r.subject + r.id)!, sub: `${r.subject} · ${r.classes} kelas · ${r.kekal}/${r.tova} kekal A`,
    x: Number(r.score), y: (100 * r.kekal) / r.tova, mine: r.id === user.id,
  }));
  const lecNote = user.role === "lecturer" ? " Hanya nama anda dipaparkan; pensyarah lain sebagai P1, P2 …" : "";
  const classList = [...new Set(d.tovClasses.map((c) => c.class))].sort();

  // Shared y-axis for the TOV and PSPM charts so the two can be compared by eye
  const vals = [...d.tovCells, ...d.pspmCells].filter((c) => c.n > 0 && c.ng !== null).map((c) => Number(c.ng));
  const lo = vals.length ? Math.max(0, Math.floor((Math.min(...vals) - 0.1) * 4) / 4) : 2;
  const domain: [number, number] = [lo, 4];

  return (
    <>
      <PageHeader title={`Unit ${title(unit)}`}
        sub={<>Prestasi subjek {subjects.join(", ")} mengikut kelas, jurusan, sistem dan pelajar, {sem}.</>}>
        <Filters>
          {units.length > 1 && <select name="u" defaultValue={unit} className="input">{units.map((x) => <option key={x} value={x}>{title(x)}</option>)}</select>}
          <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">Sem I / III</option>{hasT2 && <option value="2">Sem II / IV</option>}
          </select>
          <MultiSelect name="sub" value={scope.sub} all="Semua subjek" label="Subjek" options={subjects.map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="sis" value={scope.sis} all="Semua sistem" label="Sistem" options={SISTEM_ORDER.map((x) => ({ value: x, label: SISTEM[x] }))} />
          <MultiSelect name="jur" value={scope.jur} all="Semua jurusan" label="Jurusan" options={JURUSAN_ORDER.map((x) => ({ value: x, label: jur(x) }))} />
        </Filters>
      </PageHeader>

      {!roster?.classes ? <Empty>Tiada data untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Pelajar" value={roster.students} sub={`${sem}`} />
            <Stat label="Min NG Diagnostik" value={<span className="whitespace-nowrap text-[0.8em]">
                {diags.map((x, i) => <Fragment key={i}>{i > 0 && <span className="mx-1.5 font-normal text-muted">→</span>}{x.n && x.ng !== null ? fmt.n2(x.ng) : "—"}</Fragment>)}</span>}
              sub={diags.map((_, i) => `D${i + 1}`).join(" → ")} />
            <Stat label="Min NG TOV" value={fmt.n2(roster.tov_ng)} sub={roster.no_tov ? `${roster.no_tov} tiada TOV` : "titik mula semester"} />
            <Stat label="Min NG PSPM" value={<Big v={fmt.n2(kpi.ng)} />} tone={vsBm !== null && vsBm < 0 ? "neg" : undefined}
              sub={vsBm !== null ? `${fmt.sign(vsBm)} berbanding BMKPM` : "min nasional belum ada"} />
            <Stat label="Capai sasaran" value={<Big v={fmt.pct(kpi.pct_etr)} />} sub={`KMK ${hasP ? fmt.pct(kmk.pct_etr) : "—"}`} />
            <Stat label="Lonjakan min" value={<Big v={fmt.sign(kpi.score)} />} tone={hasP && Number(kpi.score) < 0 ? "neg" : undefined} sub={`KMK ${hasP ? fmt.sign(kmk.score) : "—"}`} />
            <Stat className="col-span-2" label="Kekal A" value={<Big v={kekalText(kpi.kekal, kpi.tova)} />}
              sub={hasP ? <>{kpi.kekal} / {kpi.tova} pelajar TOV A kekal A · KMK {fmt.pct(kmk.pct_kekal)}</> : "pelajar TOV A yang kekal A dalam PSPM"} />
          </div>

          <JumpNav items={[
            { id: "podium", label: "Podium" }, { id: "trend", label: "Pergerakan NG" }, { id: "carta", label: "TOV vs PSPM" },
            { id: "kedudukan", label: "Kedudukan" }, { id: "pelajar", label: "Senarai pelajar" },
          ]} />

          <div id="podium" className="grid scroll-mt-16 gap-6 lg:grid-cols-3">
            <Podium title="Podium min NG PSPM" scope={podScope} places={podium(d.podium, "ng")} fmtv={(v) => v.toFixed(2)} hasP={hasP} />
            <Podium title="Podium lonjakan PSPM" scope={podScope} places={podium(d.podium, "score")} fmtv={(v) => fmt.sign(v)} hasP={hasP} />
            <Podium title="Podium Kekal A" scope={podScope} places={podium(d.podium, "kekal")} fmtv={(v) => `${v.toFixed(1)}%`} hasP={hasP} />
          </div>

          <Journey rows={d.journey} />

          <div id="carta" className="mt-6 grid scroll-mt-16 gap-6 lg:grid-cols-2">
            <MeanChart title="Min NG TOV" cells={d.tovCells} domain={domain}
              hint="Titik mula pelajar." />
            <MeanChart title="Min NG PSPM" cells={d.pspmCells} domain={domain}
              hint="Paksi sama dengan carta TOV, jadi jarak antara dua carta ialah lonjakan." />
          </div>

          {hasP && <TovMatrix cells={d.matrix} href={(tov, g) => `/unit?${clean({ ...page, tov: tov === "—" ? "tiada" : tov, pspm: g || "semua" })}#pelajar`} />}

          {lkPoints.length > 0 && (
            <Card title="Lonjakan dan Kekal A pensyarah" className="mt-6"
              hint={`Setiap titik ialah seorang pensyarah bagi satu subjek yang mempunyai pelajar TOV A. Lonjakan rendah tidak semestinya lemah jika Kekal A tinggi.${lecNote}`}>
              <LonjakanKekal points={lkPoints} xRef={hasP && kmk.score !== null ? Number(kmk.score) : null} yRef={hasP && kmk.pct_kekal !== null ? Number(kmk.pct_kekal) : null} />
            </Card>
          )}

          <Card id="kedudukan" title="Kedudukan kelas dan pensyarah" className="mt-6">
            <RankTabs cols="wrap" initial={hasP ? "kelas-pspm" : "kelas-tov"} panels={[
              { id: "kelas-tov", label: "Kelas (TOV)", hint: "Disusun ikut min NG TOV dalam setiap subjek. Peratus dikira daripada pelajar yang ada TOV.", content: (<>
            <RankTable rows={tov} href={classHref} cols={[
              { h: "Min NG TOV", v: (r) => <b>{fmt.n2(r.ng)}</b> },
              { h: "A dan A-", v: (r) => r.pct_am === null ? "—" : `${fmt.n0(r.pct_am)}%` },
              { h: "B- ke bawah", s: "≤ B-", v: (r) => r.pct_low === null ? "—" : `${fmt.n0(r.pct_low)}%` },
              ...(tov.some((r) => r.no_tov) ? [{ h: "Tiada TOV", s: "Tiada", v: (r: (typeof tov)[number]) => r.no_tov || "—", cls: (r: (typeof tov)[number]) => (r.no_tov ? "neg" : "text-muted") }] : []),
            ]} />
              </>) },
              { id: "kelas-pspm", label: "Kelas (PSPM)", hint: "Disusun ikut min NG dalam setiap subjek. Tekan kelas untuk senarai pelajarnya.", content: (<>
            {!pspm.length ? <p className="text-sm text-muted">Belum ada keputusan PSPM {sem}.</p> : (
              <RankTable rows={pspm} href={classHref} cols={[
                { h: "Min NG", v: (r) => <b>{fmt.n2(r.ng)}</b> },
                { h: "Lonjakan", v: (r) => fmt.sign(r.score), cls: (r) => fmt.tone(r.score) },
                { h: "Kekal A", v: (r) => <KekalCell kekal={r.kekal} tova={r.tova} /> },
                { h: "A dan A-", v: (r) => `${fmt.n0(r.pct_am)}%` },
                { h: "B- ke bawah", s: "≤ B-", v: (r) => `${fmt.n0(r.pct_low)}%` },
              ]} />
            )}
              </>) },
              { id: "pensyarah-tov", label: "Pensyarah (TOV)", hint: `Disusun ikut min NG TOV pelajar dalam setiap subjek. Peratus dikira daripada pelajar yang ada TOV.${lecNote}`, content: (<>
            <LecTable rows={lt} me={user.id} cols={[
              { h: "Min NG TOV", v: (r) => <b>{fmt.n2(r.ng)}</b> },
              { h: "A dan A-", v: (r) => r.pct_am === null ? "—" : `${fmt.n0(r.pct_am)}%` },
              { h: "B- ke bawah", s: "≤ B-", v: (r) => r.pct_low === null ? "—" : `${fmt.n0(r.pct_low)}%` },
              ...(lt.some((r) => r.no_tov) ? [{ h: "Tiada TOV", s: "Tiada", v: (r: (typeof lt)[number]) => r.no_tov || "—", cls: (r: (typeof lt)[number]) => (r.no_tov ? "neg" : "text-muted") }] : []),
            ]} />
              </>) },
              { id: "pensyarah-pspm", label: "Pensyarah (PSPM)", hint: `Disusun ikut min NG dalam setiap subjek, semua kelas pensyarah digabung.${lecNote}`, content: (<>
            {!lp.length ? <p className="text-sm text-muted">Belum ada keputusan PSPM {sem}.</p> : (
              <LecTable rows={lp} me={user.id} cols={[
                { h: "Min NG", v: (r) => <b>{fmt.n2(r.ng)}</b> },
                { h: "Lonjakan", v: (r) => fmt.sign(r.score), cls: (r) => fmt.tone(r.score) },
                { h: "Kekal A", v: (r) => <KekalCell kekal={r.kekal} tova={r.tova} /> },
                { h: "A dan A-", v: (r) => `${fmt.n0(r.pct_am)}%` },
                { h: "B- ke bawah", s: "≤ B-", v: (r) => `${fmt.n0(r.pct_low)}%` },
              ]} />
            )}
              </>) },
            ]} />
          </Card>
        </>
      )}

      <section id="pelajar" className="mt-6 scroll-mt-16">
        <Card title="Download senarai pelajar"
          action={<div className="flex shrink-0 gap-2">
            <a href={dl("xlsx")} className="btn !min-h-9 !px-3 text-xs">Excel</a>
            <a href={dl("csv")} className="btn-ghost !min-h-9 !px-3 text-xs">CSV</a>
            <a href={`/unit/cetak?${clean({ ...page, ...f })}`} className="btn-ghost !min-h-9 !px-3 text-xs">PDF</a>
          </div>}>
          <StudentForm page={page} f={f} classes={classList} combos={combos} hasD3={hasD3} />
          {!unrestricted(user) && (
            <p className="mt-4 rounded-xl bg-navy-50 px-4 py-2.5 text-xs text-navy-900">
              Anda melihat keputusan subjek yang anda ajar bagi semua pelajar, dan subjek lain unit ini bagi pelajar kelas anda sahaja.
              {" "}Gabungan gred (4A; 3A seperti 3A 1A- dengan sorotan kuning; atau gabungan gred lain seperti 2A 2A-) dikira daripada empat subjek pelajar; gred penuh setiap gabungan hanya dipaparkan, dan hanya boleh ditapis, jika anda boleh melihat keempat-empat subjek itu.
            </p>
          )}
          <p className="mt-4 text-sm text-muted"><span className="font-semibold text-navy-900">{students.total}</span> baris
            {students.total > SHOW ? `, ${SHOW} pertama dipaparkan. Muat turun untuk senarai penuh.` : "."}</p>
          {students.rows.length > 0 && (
            <div className="-mx-5 mt-3 max-h-[36rem] divide-y divide-line overflow-auto border-t border-line md:hidden">
              {students.rows.map((r) => (
                <div key={r.matric + r.subject} className="px-5 py-3">
                  <p className="text-sm font-semibold leading-tight text-navy-900">{r.student_name}</p>
                  <p className="text-xs text-muted">{r.class} · {r.subject} {SISTEM[r.aliran_label]} · {jur(r.jurusan)} · {r.matric}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1">TOV {r.tov_grade ? <GradeChip g={r.tov_grade} /> : "—"}</span>
                    <span className="inline-flex items-center gap-1">Sasaran <GradeChip g={r.etr_grade} /></span>
                    <span className="inline-flex items-center gap-1">D1 <GradeChip g={r.d1} mark={r.d1mark} /></span>
                    <span className="inline-flex items-center gap-1">D2 <GradeChip g={r.d2} mark={r.d2mark} /></span>
                    {hasD3 && <span className="inline-flex items-center gap-1">D3 <GradeChip g={r.d3} mark={r.d3mark} /></span>}
                    <span className="inline-flex items-center gap-1">PSPM <GradeChip g={r.pspm} /></span>
                    {r.pspm && <span className={`font-semibold tabular-nums ${fmt.tone(r.score)}`}>{fmt.sign(r.score)}{r.band ? ` · ${r.band}` : ""}</span>}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1">Gabungan TOV <Gab r={r} basis="tov" /></span>
                    <span className="inline-flex items-center gap-1">PSPM <Gab r={r} basis="pspm" /></span>
                    <span>PNGS <b className="tabular-nums text-navy-900">{fmt.n2(r.pngs)}</b></span>
                    <span>PNGK <b className="tabular-nums text-navy-900">{fmt.n2(r.pngk)}</b></span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {students.rows.length > 0 && (
            <div className="mt-3 hidden max-h-[40rem] overflow-auto md:block">
              <table className="tbl text-xs">
                <thead className="sticky top-0 z-10 bg-white"><tr>
                  <th>No. matrik</th><th>Nama</th><th>Kelas</th><th>Subjek</th><th>Jurusan</th><th>TOV</th><th>Sasaran</th>
                  <th>D1</th><th>D2</th>{hasD3 && <th>D3</th>}<th>PSPM</th><th className="num">Lonjakan</th><th className="text-center">Band</th>
                  <th title="Gabungan gred empat subjek: 4A, 3A (kuning) atau gabungan gred itu sendiri">Gabungan TOV</th><th>Gabungan PSPM</th>
                  <th className="num">PNGS</th><th className="num">PNGK</th></tr></thead>
                <tbody>{students.rows.map((r) => (
                  <tr key={r.matric + r.subject}>
                    <td className="whitespace-nowrap tabular-nums text-muted">{r.matric}</td>
                    <td className="min-w-48">{r.student_name}</td><td className="whitespace-nowrap">{r.class}</td>
                    <td className="whitespace-nowrap"><span className="font-semibold">{r.subject}</span> <span className="text-muted">{SISTEM[r.aliran_label]}</span></td>
                    <td>{jur(r.jurusan)}</td>
                    <td>{r.tov_grade ? <GradeChip g={r.tov_grade} /> : <span className="whitespace-nowrap text-[11px] text-muted">Tiada TOV</span>}</td>
                    <td><GradeChip g={r.etr_grade} /></td>
                    <td className="whitespace-nowrap"><GradeChip g={r.d1} mark={r.d1mark} /></td>
                    <td className="whitespace-nowrap"><GradeChip g={r.d2} mark={r.d2mark} /></td>
                    {hasD3 && <td className="whitespace-nowrap"><GradeChip g={r.d3} mark={r.d3mark} /></td>}
                    <td><GradeChip g={r.pspm} /></td>
                    <td className={`num ${fmt.tone(r.score)}`}>{r.pspm ? fmt.sign(r.score) : "—"}</td>
                    <td className="text-center">{r.band ?? "—"}</td>
                    <td><Gab r={r} basis="tov" /></td>
                    <td><Gab r={r} basis="pspm" /></td>
                    <td className="num">{fmt.n2(r.pngs)}</td>
                    <td className="num">{fmt.n2(r.pngk)}</td>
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



type Base = { subject: string; aliran_label: string; jurusan: string; class: string; n: number; rank: number };
function RankTable<T extends Base>({ rows, cols, href }: {
  rows: T[]; href: (r: T) => string;
  cols: { h: string; s?: string; v: (r: T) => React.ReactNode; cls?: (r: T) => string }[];
}) {
  return (
    <>
    <PhoneRanks rows={rows} cols={cols} item={(r) => ({
      key: r.subject + r.class + r.aliran_label, href: href(r),
      title: r.class, meta: `${SISTEM[r.aliran_label] ?? r.aliran_label} · ${jur(r.jurusan)} · ${r.n} pelajar` })} />
    <div className="hidden max-h-[34rem] overflow-auto md:block">
      <table className="tbl">
        <thead className="sticky top-0 z-10 bg-white"><tr>
          <th className="w-10">#</th><th>Kelas</th><th>Subjek</th><th>Sistem</th><th>Jurusan</th><th className="num">Pelajar</th>
          {cols.map((c) => <th key={c.h} className="num">{c.h}</th>)}
        </tr></thead>
        <tbody>{rows.map((r, i) => {
          const first = i === 0 || rows[i - 1].subject !== r.subject;
          return (
            <tr key={r.subject + r.class + r.aliran_label} className={first && i > 0 ? "[&>td]:border-t-2 [&>td]:border-t-navy-100" : ""}>
              <td className={`tabular-nums ${r.rank === 1 ? "font-bold text-navy-900" : "text-muted"}`}>{r.rank}</td>
              <td><Link href={href(r)} className="font-semibold text-navy-700 hover:underline">{r.class}</Link></td>
              <td className="font-semibold text-navy-900">{r.subject}</td>
              <td className="whitespace-nowrap text-muted">{SISTEM[r.aliran_label]}</td>
              <td>{jur(r.jurusan)}</td>
              <td className="num">{r.n}</td>
              {cols.map((c) => <td key={c.h} className={`num ${c.cls?.(r) ?? ""}`}>{c.v(r)}</td>)}
            </tr>
          );
        })}</tbody>
      </table>
    </div>
    </>
  );
}

/** Phone view of a ranking: one compact card per row, grouped by subject, figures as small tiles. */
function PhoneRanks<T extends { subject: string; rank: number }>({ rows, cols, item }: {
  rows: T[]; cols: { h: string; s?: string; v: (r: T) => React.ReactNode; cls?: (r: T) => string }[];
  item: (r: T, i: number) => { key: string; href?: string; title: React.ReactNode; meta: string; mine?: boolean };
}) {
  return (
    <div className="-mx-5 max-h-[32rem] overflow-auto md:hidden">
      {rows.map((r, i) => {
        const it = item(r, i);
        const first = i === 0 || rows[i - 1].subject !== r.subject;
        const body = (
          <>
            <div className="flex items-center gap-3">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${r.rank === 1 ? "bg-kgold text-navy-950" : "bg-navy-50 text-navy-800"}`}>{r.rank}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-navy-900">{it.title}</p>
                <p className="truncate text-xs text-muted">{it.meta}</p>
              </div>
            </div>
            <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols.length <= 4 ? cols.length : 3}, minmax(0, 1fr))` }}>
              {cols.map((c) => (
                <div key={c.h} className="rounded-lg bg-paper px-1.5 py-1.5 text-center">
                  <p className="text-[10px] leading-tight text-muted">{c.s ?? c.h}</p>
                  <div className={`mt-0.5 whitespace-nowrap text-sm font-semibold tabular-nums ${c.cls?.(r) || "text-navy-900"}`}>{c.v(r)}</div>
                </div>
              ))}
            </div>
          </>
        );
        return (
          <div key={it.key}>
            {first && <p className="sticky top-0 z-10 border-y border-line bg-navy-50 px-5 py-1 text-xs font-bold text-navy-900">{r.subject}</p>}
            {it.href
              ? <Link href={it.href} className={`block border-b border-line px-5 py-3 active:bg-navy-50 ${it.mine ? "bg-amber-50" : ""}`}>{body}</Link>
              : <div className={`border-b border-line px-5 py-3 ${it.mine ? "bg-amber-50" : ""}`}>{body}</div>}
          </div>
        );
      })}
    </div>
  );
}

function GradeSelect({ name, value, label, none }: { name: string; value: string; label: string; none?: boolean }) {
  const options: Opt[] = [
    ...Object.entries(GRADE_GROUPS).map(([k, g]) => ({ value: k, label: g.label })),
    ...GRADES.map((g) => ({ value: g, label: g })),
    ...(none ? [{ value: "tiada", label: "Tiada TOV" }] : []),
  ];
  return <MultiSelect name={name} value={value} all={`${label}: semua`} label={label} options={options} auto={false} />;
}

function MarkRange({ n, f }: { n: 1 | 2 | 3; f: StudentFilter }) {
  const lo = f[`d${n}min`], hi = f[`d${n}max`];
  return (
    <label className="col-span-2 flex items-center gap-1.5 text-sm text-muted sm:col-span-1">
      <span className="w-16 shrink-0 sm:w-auto">Markah D{n}</span>
      <input name={`d${n}min`} defaultValue={lo} inputMode="decimal" placeholder="dari" aria-label={`Markah D${n} dari`} className="input !w-20" />
      <span>–</span>
      <input name={`d${n}max`} defaultValue={hi} inputMode="decimal" placeholder="hingga" aria-label={`Markah D${n} hingga`} className="input !w-20" />
    </label>
  );
}

function StudentForm({ page, f, classes, combos, hasD3 }: { page: Record<string, string>; f: StudentFilter; classes: string[]; combos: { tov: Opt[]; pspm: Opt[] }; hasD3: boolean }) {
  const bins = (k: string) => PNGS_BINS.map((b, i) => ({ value: String(i), label: `${k} ${b.label}` }));
  const keep = Object.entries(page).filter(([, v]) => v);
  return (
    <form action="/unit#pelajar" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:[&>select]:w-auto">
      {keep.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <MultiSelect name="kelas" value={f.kelas} all="Semua kelas" label="Kelas" options={classes.map((c) => ({ value: c, label: c }))} auto={false} />
      <GradeSelect name="tov" value={f.tov} label="TOV" none />
      <GradeSelect name="pspm" value={f.pspm} label="PSPM" />
      <MultiSelect name="st" value={f.st} all="Sasaran (PSPM): semua" label="Sasaran" options={Object.entries(ST_LABEL).filter(([k]) => k !== "tiada").map(([value, label]) => ({ value, label }))} auto={false} />
      <MultiSelect name="band" value={f.band} all="Band (PSPM): semua" label="Band" options={BANDS.map((b) => ({ value: b, label: `Band ${b}` }))} auto={false} />
      <MultiSelect name="gt" value={f.gt} all="Gabungan gred TOV: semua" label="Gabungan TOV" options={combos.tov} auto={false} />
      <MultiSelect name="gp" value={f.gp} all="Gabungan gred PSPM: semua" label="Gabungan PSPM" options={combos.pspm} auto={false} />
      <MultiSelect name="pngs" value={f.pngs} all="PNGS: semua" label="PNGS" options={bins("PNGS")} auto={false} />
      <MultiSelect name="pngk" value={f.pngk} all="PNGK: semua" label="PNGK" options={bins("PNGK")} auto={false} />
      <MarkRange n={1} f={f} />
      <MarkRange n={2} f={f} />
      {hasD3 && <MarkRange n={3} f={f} />}
      <button className="btn !min-h-10">Tapis</button>
      {hasStudentFilter(f) && <a href={`/unit?${new URLSearchParams(keep as [string, string][])}#pelajar`} className="btn-ghost">Kosongkan</a>}
    </form>
  );
}

const PLACE = {
  1: { base: "bg-kgold text-navy-950", h: "h-20", ring: "ring-kgold", label: "Pertama" },
  2: { base: "bg-[#c3c7d6] text-navy-950", h: "h-14", ring: "ring-[#c3c7d6]", label: "Kedua" },
  3: { base: "bg-[#d39a6b] text-white", h: "h-10", ring: "ring-[#d39a6b]", label: "Ketiga" },
} as const;
const nice = (n: string) => n.toLowerCase().replace(/(^|[\s'@/-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Bin|Binti|A\/[lp])\b/g, (m) => m.toLowerCase());

/** Most names a podium place may hold before the card switches from podium bars to a grid of places. */
const PODIUM_BAR_MAX = 2;

/**
 * Top three lecturers (by PSPM min NG, lonjakan or Kekal A). Names shown to celebrate.
 * Drawn as a podium (2nd · 1st · 3rd) while each place holds at most PODIUM_BAR_MAX names; when ties crowd a place
 * (common for Kekal A, where many lecturers reach 100%), each place becomes a row with its names in a grid.
 * In that layout each place folds (native <details>, so it works by tap and keyboard): the row with badge, value and
 * count stays visible; a place with more than PODIUM_BAR_MAX names starts folded, smaller places start open.
 * The count of lecturers on the podium sits at the top of the card.
 */
function Podium({ title, scope, places, fmtv, hasP }: {
  title: string; scope: string; places: ReturnType<typeof podium>; fmtv: (v: number) => string; hasP: boolean;
}) {
  const order = [2, 1, 3].map((p) => places.find((x) => x.place === p)).filter(Boolean) as typeof places;
  const show = hasP && places.length > 0;
  const total = places.reduce((t, pl) => t + pl.who.length, 0);
  const crowded = places.some((pl) => pl.who.length > PODIUM_BAR_MAX);
  const person = (w: PodiumRow, ring: string) => (
    <div key={w.id} className="flex min-w-0 flex-col items-center text-center">
      <span className={`grid h-11 w-11 place-items-center rounded-full bg-navy-50 text-xs font-bold text-navy-900 ring-2 ${ring}`}>{w.code}</span>
      <span className="mt-1 line-clamp-3 text-[11px] leading-tight text-navy-900 sm:text-xs">{nice(w.name)}</span>
    </div>
  );
  return (
    <Card title={title} hint={<>Tahniah! <b className="font-semibold text-navy-900">{scope}</b></>}
      action={show ? <span className="shrink-0 whitespace-nowrap rounded-full bg-navy-50 px-2.5 py-1 text-xs font-semibold text-navy-900"><span className="tabular-nums">{total}</span> pensyarah</span> : undefined}>
      {!show ? <p className="text-sm text-muted">Podium dipaparkan selepas keputusan PSPM keluar.</p> : crowded ? (
        <div className="@container space-y-3">
          {places.map((pl) => {
            const st = PLACE[pl.place as 1 | 2 | 3];
            return (
              <details key={pl.place} className="group" open={pl.who.length <= PODIUM_BAR_MAX || undefined}>
                <summary className="-mx-1.5 flex cursor-pointer list-none items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-paper focus-visible:outline-2 focus-visible:outline-navy-700 [&::-webkit-details-marker]:hidden">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${st.base}`}><span className="sr-only">Tempat {st.label}: </span>{pl.place}</span>
                  <span className="text-lg font-bold tabular-nums text-navy-900">{fmtv(pl.value)}</span>
                  <span className="text-xs text-muted"><span className="tabular-nums">{pl.who.length}</span> pensyarah</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-medium text-navy-700">
                    <span className="group-open:hidden">Lihat nama</span><span className="hidden group-open:inline">Tutup</span>
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 transition-transform group-open:rotate-180"><path fill="currentColor" d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" /></svg>
                  </span>
                </summary>
                <div className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-3 @sm:grid-cols-4 @xl:grid-cols-5 @2xl:grid-cols-6">
                  {pl.who.map((w) => person(w, st.ring))}
                </div>
              </details>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
          {order.map((pl) => {
            const st = PLACE[pl.place as 1 | 2 | 3];
            return (
              <div key={pl.place} className="flex min-w-0 flex-col items-center text-center">
                <div className="mb-2 flex w-full flex-col items-center gap-2">
                  {pl.who.map((w) => person(w, st.ring))}
                  <span className="text-lg font-bold tabular-nums text-navy-900">{fmtv(pl.value)}</span>
                </div>
                <div className={`flex w-full ${st.h} items-start justify-center rounded-t-lg pt-1.5 text-sm font-bold ${st.base}`} aria-label={`Tempat ${st.label}`}>{pl.place}</div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

const ALL_STAGES = [["tov", "TOV"], ["d1", "D1"], ["d2", "D2"], ["d3", "D3"], ["pspm", "PSPM"]] as const;
const LINE_COLORS = ["#6e79cc", "#c99000", "#e0242b", "#2a9d8f", "#8e5bb5"];

/** Min NG through the semester: TOV → D1 → D2 (→ D3) → PSPM, one line per subject × sistem plus the whole selection. */
function Journey({ rows }: { rows: JourneyRow[] }) {
  // D3 joins the line only when its marks exist
  const STAGES = ALL_STAGES.filter(([st]) => st !== "d3" || rows.some((r) => r.stage === "d3"));
  const groups = [...new Set(rows.filter((r) => r.subject).map((r) => `${r.subject} ${SISTEM[r.aliran_label!] ?? r.aliran_label}`))]
    .sort((a, b) => a.localeCompare(b));
  const key = (r: JourneyRow) => (r.subject ? `${r.subject} ${SISTEM[r.aliran_label!] ?? r.aliran_label}` : "Semua");
  const val = (k: string, st: string) => {
    const r = rows.find((x) => key(x) === k && x.stage === st);
    return r && r.ng !== null ? Math.round(Number(r.ng) * 100) / 100 : null;
  };
  const keys = ["Semua", ...(groups.length > 1 ? groups.slice(0, LINE_COLORS.length) : [])];
  const data = STAGES.map(([st, label]) => ({ label, ...Object.fromEntries(keys.map((k) => [k, val(k, st)])) }));
  const series = keys.map((k, i) => ({ key: k, label: k === "Semua" ? "Semua (unit)" : k, color: i === 0 ? "#1b2266" : LINE_COLORS[i - 1] }));
  return (
    <Card id="trend" title={`Pergerakan min NG: ${STAGES.map(([, l]) => l).join(" → ")}`} className="mt-6"
      hint="Min NG pelajar sepanjang semester.">
      <TrendLines rows={data} series={series} />
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-medium text-navy-700">Jadual nilai</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Subjek · sistem</th>{STAGES.map(([, l]) => <th key={l} className="num">{l}</th>)}</tr></thead>
            <tbody>{keys.map((k) => (
              <tr key={k}><td className={k === "Semua" ? "font-semibold" : ""}>{k === "Semua" ? "Semua (unit)" : k}</td>
                {STAGES.map(([st, l]) => <td key={l} className="num">{fmt.n2(val(k, st))}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}

type LBase = { id: number; code: string; name: string; visible: boolean; subject: string; classes: number; n: number; rank: number };
/** Lecturer ranking within each subject. Hidden names are numbered P1, P2 … in table order. */
function LecTable<T extends LBase>({ rows, cols, me }: {
  rows: T[]; me: number; cols: { h: string; s?: string; v: (r: T) => React.ReactNode; cls?: (r: T) => string }[];
}) {
  // Hidden names are numbered P1, P2 … in table order, the same on phone and desktop
  let k = 0;
  const names = new Map(rows.map((r) => [r.subject + r.id, r.visible ? `${r.code} · ${r.name}` : `P${++k}`]));
  return (
    <>
    <PhoneRanks rows={rows} cols={cols} item={(r) => ({
      key: r.subject + r.id, title: names.get(r.subject + r.id), meta: `${r.classes} kelas · ${r.n} pelajar`, mine: r.id === me })} />
    <div className="hidden max-h-[34rem] overflow-auto md:block">
      <table className="tbl">
        <thead className="sticky top-0 z-10 bg-white"><tr>
          <th className="w-10">#</th><th>Pensyarah</th><th>Subjek</th><th className="num">Kelas</th><th className="num">Pelajar</th>
          {cols.map((c) => <th key={c.h} className="num">{c.h}</th>)}
        </tr></thead>
        <tbody>{rows.map((r, i) => {
          const first = i === 0 || rows[i - 1].subject !== r.subject;
          return (
            <tr key={r.subject + r.id} className={`${r.id === me ? "bg-amber-50" : ""} ${first && i > 0 ? "[&>td]:border-t-2 [&>td]:border-t-navy-100" : ""}`}>
              <td className={`tabular-nums ${r.rank === 1 ? "font-bold text-navy-900" : "text-muted"}`}>{r.rank}</td>
              <td className={r.visible ? "" : "text-muted"}>{r.visible ? <><b className="text-navy-900">{r.code}</b> <span className="text-xs">{r.name}</span></> : names.get(r.subject + r.id)}</td>
              <td className="font-semibold text-navy-900">{r.subject}</td>
              <td className="num">{r.classes}</td><td className="num">{r.n}</td>
              {cols.map((c) => <td key={c.h} className={`num ${c.cls?.(r) ?? ""}`}>{c.v(r)}</td>)}
            </tr>
          );
        })}</tbody>
      </table>
    </div>
    </>
  );
}

/** TOV grade (rows) × PSPM grade (columns). Gold frame = reached sasaran. Each number opens those students below. */
function TovMatrix({ cells, href }: { cells: { tov: string; grade: string; n: number }[]; href: (tov: string, grade: string) => string }) {
  const rowTotal = (tv: string) => cells.filter((m) => m.tov === tv).reduce((a, m) => a + m.n, 0);
  const colTotal = (g: string) => cells.filter((m) => m.grade === g).reduce((a, m) => a + m.n, 0);
  const all = cells.reduce((a, m) => a + m.n, 0);
  const Tot = ({ n, to }: { n: number; to: string }) => (
    <td className="h-9 min-w-11 rounded-md bg-navy-900 p-0 font-bold text-white">
      {n ? <Link href={to} className="flex h-9 items-center justify-center hover:underline">{n}</Link> : "0"}
    </td>
  );
  const tovRows = GRADES.filter((g) => cells.some((m) => m.tov === g)).concat(cells.some((m) => m.tov === "—") ? ["—"] : []);
  const cols = GRADES.filter((g) => cells.some((m) => m.grade === g));
  const cell = (tv: string, g: string) => cells.find((m) => m.tov === tv && m.grade === g)?.n ?? 0;
  const max = Math.max(1, ...cells.map((m) => m.n));
  const etrIdx = (tv: string) => (tv === "—" ? -1 : Math.max(0, GRADES.indexOf(tv) - 1));
  return (
    <Card title="Dari TOV ke PSPM" className="mt-6" hint="Bilangan pelajar. Baca dari kiri (gred TOV) ke atas (gred PSPM). Bingkai kuning = capai sasaran. Tekan nombor untuk senarai pelajar di bawah.">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-center text-xs tabular-nums">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white" />
              <th colSpan={cols.length} className="rounded-md bg-kgold/25 py-1 text-[11px] font-bold text-navy-900">Gred PSPM →</th>
              <th />
            </tr>
            <tr>
              <th className="sticky left-0 z-10 whitespace-nowrap bg-white pr-1 text-left align-bottom"><span className="inline-block rounded-md bg-navy-100 px-1.5 py-1 text-[11px] font-bold text-navy-900">Gred TOV ↓</span></th>
              {cols.map((g) => <th key={g} className="font-semibold text-navy-900">{g}</th>)}
              <th className="whitespace-nowrap text-[11px] font-semibold leading-tight text-navy-900">Jumlah<br />TOV</th>
            </tr>
          </thead>
          <tbody>{tovRows.map((tv) => (
            <tr key={tv}>
              <td className="sticky left-0 z-10 whitespace-nowrap bg-white pl-2 text-left font-semibold text-navy-900"><span className="mr-1 text-[10px] font-medium text-muted">TOV</span>{tv === "—" ? "Tiada" : tv}</td>
              {cols.map((g) => {
                const n = cell(tv, g);
                const hit = etrIdx(tv) >= 0 && GRADES.indexOf(g) <= etrIdx(tv);
                const a = n ? 0.12 + 0.88 * (n / max) : 0;
                return (
                  <td key={g} className={`h-9 min-w-9 rounded-md p-0 ${hit && n ? "ring-2 ring-inset ring-kgold" : ""}`}
                    style={{ background: n ? `rgba(44,54,145,${a})` : "#f5f6fa", color: a > 0.5 ? "#fff" : "#1a1f3d" }}>
                    {n ? <Link href={href(tv, g)} className="flex h-9 items-center justify-center hover:underline">{n}</Link> : ""}
                  </td>
                );
              })}
              <Tot n={rowTotal(tv)} to={href(tv, "")} />
            </tr>
          ))}
          <tr>
            <td className="sticky left-0 z-10 whitespace-nowrap bg-white pl-2 text-left text-[11px] font-semibold leading-tight text-navy-900">Jumlah<br />PSPM</td>
            {cols.map((g) => <Tot key={g} n={colTotal(g)} to={href("", g)} />)}
            <Tot n={all} to={href("", "")} />
          </tr></tbody>
        </table>
      </div>
    </Card>
  );
}
