import Link from "next/link";
import { requireUser, currentSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, SISTEM, SISTEM_ORDER, type AwardRow } from "@/lib/awards";
import { PageHeader, Card, Stat, Filters, Empty, Restricted, PrintHeader, fmt } from "@/components/ui";
import { PrintButton } from "@/components/charts";
import { AwardBadge, AwardIcon } from "@/components/AwardBadge";

export const dynamic = "force-dynamic";
export const metadata = { title: "XPRO" };
type Search = { session?: string; t?: string; sis?: string; sub?: string };

/** One subject in one sistem: every lecturer's min NG on a common scale, with the BMKPM min marked. */
function Strip({ g, lo }: { g: Group; lo: number }) {
  const x = (v: number) => `${((v - lo) / (4 - lo)) * 100}%`;
  return (
    <div className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 py-1.5 sm:grid-cols-[7rem_1fr_3.5rem]">
      <p className="text-xs font-medium text-navy-900">{g.subject} <span className="text-muted">{SISTEM[g.aliran_label]}</span></p>
      <div className="relative h-7 rounded-md bg-paper">
        {g.bmkpm !== null && (
          <div className="absolute inset-y-0 border-l-2 border-dashed border-kred-600" style={{ left: x(g.bmkpm) }} title={`Min BMKPM ${g.bmkpm.toFixed(2)}`} />
        )}
        {g.rows.map((r) => (
          <span key={r.code} title={`${r.code} · ${r.name}: ${fmt.n2(r.ng)}${r.bmkpm_award ? " (melepasi BMKPM)" : ""}`}
            className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${r.bmkpm_award ? "bg-navy-700" : "bg-[#b9bed3]"}`}
            style={{ left: x(Number(r.ng)) }} />
        ))}
      </div>
      <p className="text-right text-xs tabular-nums text-muted"><b className="text-navy-900">{g.rows.filter((r) => r.bmkpm_award).length}</b>/{g.rows.length}</p>
    </div>
  );
}

type Group = { subject: string; aliran_label: string; bmkpm: number | null; rows: AwardRow[] };

export default async function XproPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canBoard(user, "xpro"))
    return <Restricted title="XPRO" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK XPRO unit, pentadbir dan ketua. Minta admin melantik anda sebagai JK XPRO unit anda di halaman Pengguna.</Restricted>;

  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const units = await boardUnits(user, "xpro");
  const all = await lecturerAwards(session, term, undefined, units);

  const subjects = [...new Set(all.map((r) => r.subject))].sort();
  const sistems = SISTEM_ORDER.filter((s) => all.some((r) => r.aliran_label === s));
  const sis = sistems.includes(sp.sis ?? "") ? sp.sis! : "";
  const sub = subjects.includes(sp.sub ?? "") ? sp.sub! : "";
  const rows = all.filter((r) => (!sis || r.aliran_label === sis) && (!sub || r.subject === sub));

  const groups: Group[] = [];
  for (const r of rows) {
    let g = groups.find((x) => x.subject === r.subject && x.aliran_label === r.aliran_label);
    if (!g) groups.push(g = { subject: r.subject, aliran_label: r.aliran_label, bmkpm: r.bmkpm === null ? null : Number(r.bmkpm), rows: [] });
    g.rows.push(r);
  }
  groups.sort((a, b) => a.subject.localeCompare(b.subject) || SISTEM_ORDER.indexOf(a.aliran_label) - SISTEM_ORDER.indexOf(b.aliran_label));

  const a1 = rows.filter((r) => r.bmkpm_award), a2 = rows.filter((r) => r.top5);
  const people = (rs: AwardRow[]) => new Set(rs.map((r) => r.code));
  const both = [...people(a1)].filter((c) => people(a2).has(c)).length;
  const lo = Math.max(0, Math.floor(Math.min(...rows.map((r) => Number(r.ng)), ...groups.map((g) => g.bmkpm ?? 4)) * 10) / 10 - 0.1);
  const exam = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";
  const recipients = rows.filter((r) => r.bmkpm_award || r.top5);
  // Lecturers (incl. committee accounts) can open only their own profile, so other names are plain text for them
  const Who = ({ r, className, children }: { r: AwardRow; className: string; children: React.ReactNode }) =>
    user.role !== "lecturer" || r.code === user.code
      ? <Link href={`/lecturers/${r.code}?t=${term}`} className={`${className} hover:underline`} title={r.name}>{children}</Link>
      : <span className={className} title={r.name}>{children}</span>;

  return (
    <>
      <PrintHeader title="XPRO" sub={`Sesi ${session} · ${exam}`} />
      <PageHeader title="XPRO"
        sub={<>Rujukan JK XPRO. Prestasi pensyarah bagi setiap subjek dan sistem, menggabungkan semua pelajar yang diajar. {exam}.{units && <> Subjek unit <b>{units.join(", ")}</b>{subjects.length ? ` (${subjects.join(", ")})` : ""}.</>}</>}>
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <select name="sis" defaultValue={sis} className="input">
            <option value="">Semua sistem</option>{sistems.map((s) => <option key={s} value={s}>{SISTEM[s]}</option>)}
          </select>
          <select name="sub" defaultValue={sub} className="input">
            <option value="">Semua subjek</option>{subjects.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Filters>
      </PageHeader>

      {!rows.length ? <Empty>Tiada keputusan PSPM untuk pilihan ini.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Subjek × sistem" value={groups.length} sub={`${people(rows).size} pensyarah dinilai`} />
            <Stat label="Anugerah 1" value={people(a1).size} sub="pensyarah melepasi min BMKPM" />
            <Stat label="Anugerah 2" value={people(a2).size} sub="pensyarah dalam 5 min NG teratas" />
            <Stat label="Kedua-dua anugerah" value={both} sub="pensyarah" />
          </div>

          <Card className="mt-6" title="Slip pensyarah" hint={`Slip rasmi PdP untuk setiap pensyarah ${units ? "subjek unit anda" : "semua subjek"}, satu muka surat setiap slip. Ikut semester dipilih.`}>
            <div className="flex flex-wrap gap-2">
              {(["pencapaian", "perancangan"] as const).map((k) => (
                <Link key={k} href={`/xpro/slip?session=${encodeURIComponent(session)}&t=${term}&kind=${k}${sub ? `&sub=${sub}` : ""}${sis ? `&sys=${sis.startsWith("SDS") ? "SDS" : "SES"}` : ""}`} className="btn-ghost">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>
                  Slip {k}
                </Link>
              ))}
            </div>
          </Card>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
            <Card title="Kriteria" className="xl:col-span-2">
              <div className="grid gap-4 text-sm md:grid-cols-2">
                <div className="flex gap-3">
                  <AwardIcon kind="bmkpm" className="h-8 w-8 shrink-0" />
                  <p><b className="text-navy-900">Anugerah 1: Melepasi min BMKPM.</b> Min NG PSPM semua pelajar pensyarah dalam satu subjek dan sistem lebih tinggi daripada min BMKPM (nasional) bagi subjek dan sistem yang sama.</p>
                </div>
                <div className="flex gap-3">
                  <AwardIcon kind="top5" className="h-8 w-8 shrink-0" />
                  <p><b className="text-navy-900">Anugerah 2: 5 min NG teratas.</b> Lima nilai min NG tertinggi (2 titik perpuluhan) bagi setiap subjek dan sistem. Jika seri, semua pensyarah dengan nilai yang sama menerima kedudukan yang sama, jadi penerima boleh melebihi 5 orang.</p>
                </div>
              </div>
            </Card>

            <Card title="Anugerah 1: Melepasi min BMKPM" className="xl:col-span-2"
              hint="Setiap titik ialah seorang pensyarah. Biru = melepasi min BMKPM (garis merah). Kanan: penerima / jumlah pensyarah.">
              <div className="flex justify-between pl-[6.25rem] pr-[3.75rem] text-[11px] tabular-nums text-muted sm:pl-[7.75rem] sm:pr-[4.25rem]">
                <span>{lo.toFixed(2)}</span><span>min NG</span><span>4.00</span>
              </div>
              <div className="divide-y divide-line/60">{groups.map((g) => <Strip key={g.subject + g.aliran_label} g={g} lo={lo} />)}</div>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-navy-700" />Melepasi BMKPM</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[#b9bed3]" />Tidak melepasi</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 border-l-2 border-dashed border-kred-600" />Min BMKPM</span>
              </div>
            </Card>
          </div>

          <h2 className="section-title mt-8">Anugerah 2: 5 min NG teratas</h2>
          <p className="hint mb-3">Bar menunjukkan min NG pensyarah. Nombor dalam bulatan ialah kedudukan; kedudukan sama bermakna seri.</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => {
              const top = g.rows.filter((r) => r.top5);
              const min = Math.min(...top.map((r) => Number(r.ng))) - 0.05;
              return (
                <Card key={g.subject + g.aliran_label} title={`${g.subject} · ${SISTEM[g.aliran_label]}`}
                  hint={`${g.rows.length} pensyarah${g.bmkpm !== null ? ` · min BMKPM ${g.bmkpm.toFixed(2)}` : ""}`}>
                  <ol className="space-y-2">
                    {top.map((r) => (
                      <li key={r.code} className="grid grid-cols-[1.75rem_1fr] items-center gap-2">
                        <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${r.rank === 1 ? "bg-kgold text-navy-950" : "bg-navy-50 text-navy-800"}`}>{r.rank}</span>
                        <div className="min-w-0">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <Who r={r} className="truncate font-medium text-navy-900">
                              {r.code} <span className="font-normal text-muted">{r.name}</span>
                            </Who>
                            <span className="shrink-0 font-semibold tabular-nums text-navy-900">{fmt.n2(r.ng)}</span>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-paper">
                            <div className="h-full rounded-full bg-navy-600" style={{ width: `${Math.max(4, ((Number(r.ng) - min) / (4 - min)) * 100)}%` }} />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </Card>
              );
            })}
          </div>

          <Card className="mt-8" title="Senarai penerima" hint={`${recipients.length} anugerah kepada ${people(recipients).size} pensyarah. ${user.role !== "lecturer" ? " Klik nama untuk profil." : ""}`}
            action={<PrintButton ghost label="Simpan PDF" />}>
            <div className="-mx-5 overflow-x-auto sm:mx-0">
              <table className="tbl text-sm">
                <thead><tr>
                  <th className="text-left">Pensyarah</th><th className="text-left">Unit</th><th className="text-left">Subjek</th><th className="text-left">Sistem</th>
                  <th className="num">Pelajar</th><th className="num">Min NG</th><th className="num">Min BMKPM</th><th className="num">Kedudukan</th><th className="text-left">Anugerah</th>
                </tr></thead>
                <tbody>
                  {recipients.map((r) => (
                    <tr key={r.code + r.subject + r.aliran_label}>
                      <td className="text-left"><Who r={r} className="font-medium text-navy-900">{r.code}</Who> <span className="text-muted">{r.name}</span></td>
                      <td className="text-left text-muted">{r.unit}</td>
                      <td className="text-left">{r.subject}</td><td className="text-left">{SISTEM[r.aliran_label]}</td>
                      <td className="num">{r.n}</td><td className="num font-semibold">{fmt.n2(r.ng)}</td><td className="num">{fmt.n2(r.bmkpm)}</td>
                      <td className="num">{r.rank} / {r.of}</td>
                      <td className="text-left"><div className="flex flex-wrap gap-1">
                        {r.bmkpm_award && <AwardBadge kind="bmkpm">BMKPM</AwardBadge>}
                        {r.top5 && <AwardBadge kind="top5">Top 5</AwardBadge>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
