import Link from "next/link";
import { requireUser, currentSession, canBoard, canSijil, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, awardClasses, awardsFor, byJurusan, jur, sapText, JURUSAN_ORDER, hasAward, AWARD_NAME, AWARD_RULE, SISTEM, SISTEM_ORDER, type AwardRow, type AwardKind } from "@/lib/awards";
import { MultiSelect, PageHeader, Card, Stat, Filters, Empty, Restricted, PrintHeader, fmt } from "@/components/ui";
import { pick, picks, single, named } from "@/lib/multi";
import { AwardBadge, AwardIcon, AWARD_STYLE } from "@/components/AwardBadge";
import { XproCheck, type CheckRow } from "@/components/XproCheck";

export const dynamic = "force-dynamic";
export const metadata = { title: "XPRO" };
type Search = { session?: string; t?: string; sis?: string | string[]; sub?: string | string[]; jur?: string | string[] };

/**
 * One subject in one sistem: every lecturer as a dot on a common scale, with reference lines (BMKPM min, band edges).
 * Dots take the colour of the award they earn on this chart.
 */
function Strip({ g, lo, hi, value, marks, dot, count }: {
  g: Group; lo: number; hi: number; value: (r: AwardRow) => number | null;
  marks: { at: number; color: string; label: string }[]; dot: (r: AwardRow) => string | null; count: string;
}) {
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  return (
    <div className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-3 py-1.5 sm:grid-cols-[7rem_1fr_4rem]">
      <p className="text-xs font-medium text-navy-900">{g.subject} <span className="text-muted">{SISTEM[g.aliran_label]}</span></p>
      <div className="relative h-7 rounded-md bg-paper">
        {marks.map((m) => <div key={m.label} className="absolute inset-y-0 border-l-2 border-dashed" style={{ left: x(m.at), borderColor: m.color }} title={m.label} />)}
        {g.rows.map((r) => {
          const v = value(r);
          if (v === null) return null;
          const c = dot(r);
          return <span key={r.code} title={`${r.code} · ${r.name}: ${fmt.sign(v).replace("±", "")}`}
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
            style={{ left: x(v), background: c ?? "#c3c7d6", boxShadow: c ? `0 0 0 1px ${c}` : undefined }} />;
        })}
      </div>
      <p className="text-right text-xs tabular-nums text-muted">{count}</p>
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.line ? <span className="h-3 border-l-2 border-dashed" style={{ borderColor: i.color }} /> : <span className="h-3 w-3 rounded-full" style={{ background: i.color }} />}{i.label}
        </span>
      ))}
    </div>
  );
}

type Group = { subject: string; aliran_label: string; bmkpm: number | null; rows: AwardRow[] };

const XBTN = "flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-3 text-sm font-semibold text-kgold hover:bg-navy-800 sm:justify-start sm:px-4 sm:py-2.5";

export default async function XproPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canBoard(user, "xpro"))
    return <Restricted title="XPRO" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK XPRO unit, pentadbir dan ketua. Minta admin melantik anda sebagai JK XPRO unit anda di halaman Pengguna.</Restricted>;
  const sijil = canSijil(user); // sijil and the recipient list: JK Sijil, Admin, Pengurusan only

  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const units = await boardUnits(user, "xpro");
  const [all, classRows] = await Promise.all([lecturerAwards(session, term, undefined, units), awardClasses(session, term, units)]);

  const subjects = [...new Set(all.map((r) => r.subject))].sort();
  const sistems = SISTEM_ORDER.filter((s) => all.some((r) => r.aliran_label === s));
  const sis = pick(sp.sis, sistems);
  const sub = pick(sp.sub, subjects);
  const jurs = JURUSAN_ORDER.filter((j) => all.some((r) => r.sap.some((c) => c.jurusan === j)));
  const jr = pick(sp.jur, jurs);
  const rows = byJurusan(all.filter((r) => (!sis || picks(sis).includes(r.aliran_label)) && (!sub || picks(sub).includes(r.subject))), jr);
  // Certificates and slips pick one subject / system themselves; pass only a single choice on.
  const sub1 = single(sub), sys1 = [...new Set(picks(sis).map((s) => (s.startsWith("SDS") ? "SDS" : "SES")))];

  const groups: Group[] = [];
  for (const r of rows) {
    let g = groups.find((x) => x.subject === r.subject && x.aliran_label === r.aliran_label);
    if (!g) groups.push(g = { subject: r.subject, aliran_label: r.aliran_label, bmkpm: r.bmkpm === null ? null : Number(r.bmkpm), rows: [] });
    g.rows.push(r);
  }
  groups.sort((a, b) => a.subject.localeCompare(b.subject) || SISTEM_ORDER.indexOf(a.aliran_label) - SISTEM_ORDER.indexOf(b.aliran_label));

  const kinds = awardsFor(term);
  const people = (rs: AwardRow[]) => new Set(rs.map((r) => r.code));
  const won = (k: AwardKind) => rows.filter((r) => r[k]);
  const lo = Math.max(0, Math.floor(Math.min(...rows.map((r) => Number(r.ng)), ...groups.map((g) => g.bmkpm ?? 4)) * 10) / 10 - 0.1);
  const ljs = rows.map((r) => r.lonjakan).filter((v): v is string => v !== null).map(Number);
  const ljLo = Math.floor(Math.min(-0.4, ...ljs) * 10) / 10, ljHi = Math.ceil(Math.max(0.8, ...ljs) * 10) / 10;
  const exam = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";
  const recipients = rows.filter(hasAward);
  const C = (k: AwardKind) => AWARD_STYLE[k].fill;
  const qs = new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sis, sub, jur: jr }).filter(([, v]) => v))).toString();
  // Sapphire categories: subject × sistem × jurusan, each with its lecturers' figures for that jurusan's students
  type SapEntry = { r: AwardRow; ng: number; n: number; rank: number; won: boolean };
  const sapMap = new Map<string, { key: string; subject: string; aliran_label: string; jurusan: string; rows: SapEntry[] }>();
  for (const r of rows) for (const c of r.sap) {
    const key = `${r.subject}|${r.aliran_label}|${c.jurusan}`;
    let g = sapMap.get(key);
    if (!g) sapMap.set(key, g = { key, subject: r.subject, aliran_label: r.aliran_label, jurusan: c.jurusan, rows: [] });
    g.rows.push({ r, ng: Number(c.ng), n: c.n, rank: c.rank, won: c.won });
  }
  const sapGroups = [...sapMap.values()].sort((a, b) => a.subject.localeCompare(b.subject)
    || SISTEM_ORDER.indexOf(a.aliran_label) - SISTEM_ORDER.indexOf(b.aliran_label) || JURUSAN_ORDER.indexOf(a.jurusan) - JURUSAN_ORDER.indexOf(b.jurusan));
  for (const g of sapGroups) g.rows.sort((a, b) => a.rank - b.rank || a.r.code.localeCompare(b.r.code));
  const check: CheckRow[] = rows.map((r) => ({
    key: `${r.code}|${r.subject}|${r.aliran_label}`, code: r.code, name: r.name, unit: r.unit, subject: r.subject,
    sistem: SISTEM[r.aliran_label], sistemOrder: SISTEM_ORDER.indexOf(r.aliran_label), n: r.n, ng: Number(r.ng),
    bmkpm: r.bmkpm === null ? null : Number(r.bmkpm), lonjakan: r.lonjakan === null ? null : Number(r.lonjakan), band: r.band,
    rank: r.rank, of: r.of, sapText: sapText(r), awards: Object.fromEntries(kinds.map((k) => [k, r[k]])),
    classes: classRows.filter((c) => c.staff_id === r.staff_id && c.subject === r.subject && c.aliran_label === r.aliran_label)
      .map((c) => ({ class: c.class, n: c.n, ng: Number(c.ng), lonjakan: c.lonjakan === null ? null : Number(c.lonjakan) })),
  }));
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
          <MultiSelect name="sis" value={sis} all="Semua sistem" label="Sistem" options={sistems.map((s) => ({ value: s, label: SISTEM[s] }))} />
          <MultiSelect name="sub" value={sub} all="Semua subjek" label="Subjek" options={subjects.map((s) => ({ value: s, label: s }))} />
          <MultiSelect name="jur" value={jr} all="Semua jurusan" label="Jurusan" options={jurs.map((j) => ({ value: j, label: jur(j) }))} />
        </Filters>
      </PageHeader>

      {rows.length > 0 && (
        <div className="no-print mb-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {/* Sijil and the official recipient list belong to JK Sijil (with Admin and Pengurusan) */}
          {sijil && <>
          <Link href={`/sijil/senarai?${new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sis, sub, jur: jr }).filter(([, v]) => v)))}`} target="_blank" rel="noopener" className={XBTN}>
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg><span>Senarai penerima</span>
          </Link>
          <Link href={`/sijil?session=${encodeURIComponent(session)}&t=${term}${sub1 ? `&sub=${sub1}` : ""}`} className={XBTN}>
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="9" r="6" /><path d="M8.5 14 7 22l5-3 5 3-1.5-8" /></svg><span>Sijil pencapaian</span>
          </Link>
          </>}
          {(["pencapaian", "perancangan"] as const).map((k) => (
            <Link key={k} href={`/xpro/slip?session=${encodeURIComponent(session)}&t=${term}&kind=${k}${sub1 ? `&sub=${sub1}` : ""}${sys1.length === 1 ? `&sys=${sys1[0]}` : ""}`} className={XBTN}>
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></svg><span>Slip {k}</span>
            </Link>
          ))}
        </div>
      )}

      {jr && <p className="mb-4 rounded-xl bg-navy-50 px-4 py-2.5 text-sm text-navy-800">Jurusan <b>{named(jr, jur)}</b>: pensyarah yang mengajar pelajar {named(jr, jur)}. Sapphire bagi kategori {named(jr, jur)} sahaja; Emas, Opal{term === 2 ? " dan Amethyst" : ""} tetap dinilai atas semua pelajar pensyarah dalam subjek dan sistem itu.</p>}
      {!rows.length ? <Empty>Tiada keputusan PSPM untuk pilihan ini.</Empty> : (
        <>
          <div className={`grid grid-cols-2 gap-3 ${kinds.length === 4 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
            <Stat label="Subjek × sistem" value={groups.length} sub={`${people(rows).size} pensyarah dinilai`} />
            {kinds.map((k) => (
              <Stat key={k} label={<span className="inline-flex items-center gap-1.5"><AwardIcon kind={k} />{AWARD_NAME[k]}</span>}
                value={people(won(k)).size} sub={AWARD_RULE[k]} />
            ))}
          </div>


          <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
            <Card title={`Anugerah ${exam}`} className="xl:col-span-2"
              hint="Setiap anugerah dinilai bagi setiap subjek dan sistem, menggabungkan semua pelajar pensyarah. Amethyst hanya untuk PSPM Sem II / IV.">
              <div className={`grid gap-4 text-sm md:grid-cols-2 ${kinds.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
                {kinds.map((k) => (
                  <div key={k} className="flex gap-3">
                    <AwardIcon kind={k} className="h-9 w-9 shrink-0" />
                    <p><b className="text-navy-900">{AWARD_NAME[k]}: {AWARD_RULE[k]}.</b> {{
                      emas: "Min NG PSPM pensyarah lebih tinggi daripada min BMKPM (nasional) bagi subjek dan sistem yang sama.",
                      opal: "Lonjakan min pelajar pensyarah (NG PSPM − NG TOV) +0.33 ke atas, iaitu band A (Cemerlang 1) atau A* (Cemerlang 2).",
                      amethyst: "Lonjakan min dalam band B (Sangat Baik): 0.00 hingga bawah +0.33. Pensyarah yang mencapai band A atau A* menerima Opal.",
                      sapphire: "Lima nilai min NG tertinggi (2 titik perpuluhan) bagi setiap jurusan (Hayat, Fizikal, Teknologi, Komputer, Perakaunan) dalam setiap subjek dan sistem, dikira daripada pelajar jurusan itu sahaja. Seri berkongsi kedudukan.",
                    }[k]}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Emas: melepasi min BMKPM" className="xl:col-span-2"
              hint="Setiap titik ialah seorang pensyarah, mengikut min NG. Kanan: penerima / jumlah pensyarah.">
              <div className="flex justify-between pl-[6.25rem] pr-[4.25rem] text-[11px] tabular-nums text-muted sm:pl-[7.75rem] sm:pr-[4.75rem]">
                <span>{lo.toFixed(2)}</span><span>min NG</span><span>4.00</span>
              </div>
              <div className="divide-y divide-line/60">{groups.map((g) => (
                <Strip key={g.subject + g.aliran_label} g={g} lo={lo} hi={4} value={(r) => Number(r.ng)}
                  marks={g.bmkpm !== null ? [{ at: g.bmkpm, color: "#e0242b", label: `Min BMKPM ${g.bmkpm.toFixed(2)}` }] : []}
                  dot={(r) => (r.emas ? C("emas") : null)} count={`${g.rows.filter((r) => r.emas).length}/${g.rows.length}`} />
              ))}</div>
              <Legend items={[{ label: "Emas", color: C("emas") }, { label: "Tidak melepasi", color: "#c3c7d6" }, { label: "Min BMKPM", color: "#e0242b", line: true }]} />
            </Card>

            <Card title={kinds.includes("amethyst") ? "Opal dan Amethyst: lonjakan min" : "Opal: lonjakan cemerlang"} className="xl:col-span-2"
              hint={`Setiap titik ialah seorang pensyarah, mengikut lonjakan min pelajarnya. Garis: +0.33 (band A)${kinds.includes("amethyst") ? " dan 0.00 (band B)" : ""}. Kanan: penerima / jumlah pensyarah.`}>
              <div className="flex justify-between pl-[6.25rem] pr-[4.25rem] text-[11px] tabular-nums text-muted sm:pl-[7.75rem] sm:pr-[4.75rem]">
                <span>{fmt.sign(ljLo)}</span><span>lonjakan min</span><span>{fmt.sign(ljHi)}</span>
              </div>
              <div className="divide-y divide-line/60">{groups.map((g) => (
                <Strip key={g.subject + g.aliran_label} g={g} lo={ljLo} hi={ljHi} value={(r) => (r.lonjakan === null ? null : Number(r.lonjakan))}
                  marks={[{ at: 0.33, color: AWARD_STYLE.opal.edge, label: "+0.33: band A" }, ...(kinds.includes("amethyst") ? [{ at: 0, color: AWARD_STYLE.amethyst.edge, label: "0.00: band B" }] : [])]}
                  dot={(r) => (r.opal ? AWARD_STYLE.opal.edge : r.amethyst ? C("amethyst") : null)}
                  count={`${g.rows.filter((r) => r.opal || r.amethyst).length}/${g.rows.length}`} />
              ))}</div>
              <Legend items={[{ label: "Opal (A / A*)", color: AWARD_STYLE.opal.edge }, ...(kinds.includes("amethyst") ? [{ label: "Amethyst (B)", color: C("amethyst") }] : []), { label: "Tiada", color: "#c3c7d6" }]} />
            </Card>
          </div>

          <h2 className="section-title mt-8 inline-flex items-center gap-2"><AwardIcon kind="sapphire" className="h-5 w-5" />Sapphire: 5 min NG tertinggi setiap jurusan</h2>
          <p className="hint mb-3">Dinilai berasingan bagi setiap jurusan (Hayat, Fizikal, Teknologi, Komputer, Perakaunan) dalam setiap subjek dan sistem. Bar ialah min NG pensyarah bagi pelajar jurusan itu (bilangan pelajar dalam kurungan). Nombor dalam bulatan ialah kedudukan; kedudukan sama bermakna seri.</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sapGroups.map((g) => {
              const top = g.rows.filter((x) => x.won);
              const min = Math.min(...top.map((x) => x.ng)) - 0.05;
              return (
                <Card key={g.key} title={`${g.subject} · ${SISTEM[g.aliran_label]} · ${jur(g.jurusan)}`}
                  hint={`${g.rows.length} pensyarah mengajar pelajar ${jur(g.jurusan)}`}>
                  <ol className="space-y-2">
                    {top.map((x) => (
                      <li key={x.r.code} className="grid grid-cols-[1.75rem_1fr] items-center gap-2">
                        <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${x.rank === 1 ? "bg-kgold text-navy-950" : "bg-navy-50 text-navy-800"}`}>{x.rank}</span>
                        <div className="min-w-0">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <Who r={x.r} className="truncate font-medium text-navy-900">
                              {x.r.code} <span className="font-normal text-muted">{x.r.name}</span>
                            </Who>
                            <span className="shrink-0 font-semibold tabular-nums text-navy-900">{x.ng.toFixed(2)} <span className="text-[11px] font-normal text-muted">({x.n})</span></span>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-paper">
                            <div className="h-full rounded-full" style={{ background: C("sapphire"), width: `${Math.max(4, ((x.ng - min) / (4 - min)) * 100)}%` }} />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </Card>
              );
            })}
          </div>

          <Card className="mt-8" title="Semakan: semua pensyarah"
            hint={`Angka yang menentukan setiap anugerah, untuk disemak bersama rakan unit. ${rows.length} baris (pensyarah × subjek × sistem). Tekan tajuk lajur untuk susun; tekan baris untuk kelas yang membentuk angka itu.`}
            action={<a href={`/api/xpro/semakan?${qs}`} className="btn-ghost no-print whitespace-nowrap">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>
              Excel
            </a>}>
            <XproCheck rows={check} kinds={kinds} names={AWARD_NAME} colors={{ emas: AWARD_STYLE.emas.edge, opal: AWARD_STYLE.opal.edge, amethyst: AWARD_STYLE.amethyst.edge, sapphire: AWARD_STYLE.sapphire.fill }} />
          </Card>

          {sijil && (
          <Card className="mt-8" title="Senarai penerima" hint={`${recipients.length} anugerah kepada ${people(recipients).size} pensyarah. ${user.role !== "lecturer" ? " Klik nama untuk profil." : ""}`}>
            <div className="-mx-5 hidden overflow-x-auto sm:mx-0 md:block">
              <table className="tbl text-sm">
                <thead><tr>
                  <th className="text-left">Pensyarah</th><th className="text-left">Unit</th><th className="text-left">Subjek</th><th className="text-left">Sistem</th>
                  <th className="num">Pelajar</th><th className="num">Min NG</th><th className="num">Min BMKPM</th><th className="num">Lonjakan</th><th className="text-left">Kedudukan (jurusan)</th><th className="text-left">Anugerah</th>
                </tr></thead>
                <tbody>
                  {recipients.map((r) => (
                    <tr key={r.code + r.subject + r.aliran_label}>
                      <td className="text-left"><Who r={r} className="font-medium text-navy-900">{r.code}</Who> <span className="text-muted">{r.name}</span></td>
                      <td className="text-left text-muted">{r.unit}</td>
                      <td className="text-left">{r.subject}</td><td className="text-left">{SISTEM[r.aliran_label]}</td>
                      <td className="num">{r.n}</td><td className="num font-semibold">{fmt.n2(r.ng)}</td><td className="num">{fmt.n2(r.bmkpm)}</td>
                      <td className="num">{fmt.sign(r.lonjakan)} <span className="text-[11px] text-muted">{r.band}</span></td>
                      <td className="whitespace-nowrap text-left text-xs">{sapText(r)}</td>
                      <td className="text-left"><div className="flex flex-wrap gap-1">
                        {kinds.filter((k) => r[k] && k !== "sapphire").map((k) => <AwardBadge key={k} kind={k}>{AWARD_NAME[k]}</AwardBadge>)}
                        {r.sap.filter((c) => c.won).map((c) => <AwardBadge key={c.jurusan} kind="sapphire">Sapphire · {jur(c.jurusan)} #{c.rank}</AwardBadge>)}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Phone: one card per lecturer × subject × sistem, awards one per line */}
            <div className="-mx-5 divide-y divide-line md:hidden">
              {recipients.map((r) => (
                <div key={r.code + r.subject + r.aliran_label} className="px-5 py-3">
                  <p className="text-sm"><Who r={r} className="font-semibold text-navy-900">{r.code}</Who> <span className="text-muted">{r.name}</span></p>
                  <p className="mt-0.5 text-xs text-muted">{r.subject} · {SISTEM[r.aliran_label]} · {r.unit} · {r.n} pelajar · min NG {fmt.n2(r.ng)} · lonjakan {fmt.sign(r.lonjakan)}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {kinds.filter((k) => r[k] && k !== "sapphire").map((k) => <AwardBadge key={k} kind={k}>{AWARD_NAME[k]}</AwardBadge>)}
                    {r.sap.filter((c) => c.won).map((c) => <AwardBadge key={c.jurusan} kind="sapphire">Sapphire · {jur(c.jurusan)} #{c.rank}</AwardBadge>)}
                  </div>
                </div>
              ))}
            </div>
          </Card>
          )}
        </>
      )}
    </>
  );
}
