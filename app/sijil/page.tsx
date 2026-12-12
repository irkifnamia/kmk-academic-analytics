import Link from "next/link";
import { q } from "@/lib/db";
import { requireUser, currentSession, canSijil } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, awardsFor, hasAward, byJurusan, jur, AWARD_NAME, SISTEM, SISTEM_ORDER, JURUSAN_ORDER, type AwardKind, type AwardRow } from "@/lib/awards";
import { AwardIcon } from "@/components/AwardBadge";
import { CertDecor } from "@/components/CertDecor";
import { PrintButton } from "@/components/charts";
import { Empty, Restricted, PageHeader, Filters, MultiSelect } from "@/components/ui";
import { pick, picks, named } from "@/lib/multi";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/cinzel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sijil" };

type Search = { session?: string; t?: string; sis?: string | string[]; sub?: string | string[]; jur?: string | string[]; code?: string };
type Line = { kind: AwardKind; text: string };
/** sap: the Sapphire sijil (its own certificate); otherwise the Emas / Opal / Amethyst sijil. */
type Cert = { no: string; code: string; name: string; sap: boolean; subjects: string[]; lines: Line[] };

// Sistem on the certificate, by semester: PSPM I/III gives "SDS Semester 1", "SES Semester 1" (SES 1|2, first year)
// and "SES Semester 3" (SES 3|4, second year); PSPM II/IV gives Semester 2, 2 and 4. Filters and the recipient list keep SDS / SES 1|2 / SES 3|4.
const sistemOnCert = (label: string, term: number) =>
  label === "SDS-1|2" ? `SDS Semester ${term}` : label === "SES-1|2" ? `SES Semester ${term}` : label === "SES-3|4" ? `SES Semester ${term + 2}` : SISTEM[label] ?? label;
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The subjects of a lecturer's awards (printed under the name as "Matematik (SM)") and one line per award.
 * Each lecturer gets up to two sijil. The first lists Emas, Opal and Amethyst, one line each, e.g.
 * "Emas · Melebihi Min BMKPM · SDS Semester 2". The Sapphire sijil prints "Sapphire · Lima Min Tertinggi Dalam Jurusan"
 * once as a heading and then one line per jurusan won, e.g. "Jurusan Sains Hayat · SES Semester 4".
 * If the awards span more than one subject, all of them are listed and every line also names its subject.
 */
/** The reason printed after each award name on the certificate. */
const REASON: Record<AwardKind, string> = {
  emas: "Melebihi Min BMKPM",
  opal: "Lonjakan Cemerlang",
  amethyst: "Mencapai Lonjakan",
  sapphire: "Lima Min Tertinggi Dalam Jurusan",
};

function linesFor(rows: AwardRow[], kinds: AwardKind[], term: number, label: (code: string) => string): { subjects: string[]; lines: Line[] } {
  const won = rows.filter((r) => kinds.some((k) => r[k]));
  const codes = [...new Set(won.map((r) => r.subject))].sort();
  const one = codes.length === 1;
  const out: Line[] = [];
  for (const k of kinds) {
    for (const r of won) {
      if (!r[k]) continue;
      const subj = `${one ? "" : `${label(r.subject)} · `}${sistemOnCert(r.aliran_label, term)}`;
      if (k === "sapphire") for (const c of r.sap.filter((c) => c.won)) out.push({ kind: k, text: `Jurusan ${title(c.jurusan)} · ${subj}` });
      else out.push({ kind: k, text: `${AWARD_NAME[k]} · ${REASON[k]} · ${subj}` });
    }
  }
  // An identical line is printed once.
  const seen = new Set<string>();
  return { subjects: codes.map(label), lines: out.filter((l) => !seen.has(l.text) && !!seen.add(l.text)) };
}

/** JK Sijil: one printable certificate per lecturer listing all of that lecturer's XPRO awards for the semester, every unit. */
export default async function XproCertificates({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canSijil(user)) return <Restricted title="Sijil" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK Sijil, pentadbir dan pengurusan. Minta admin melantik anda ke JK Sijil di halaman Pengguna.</Restricted>;
  const units = null as string[] | null; // JK Sijil, Admin and Pengurusan: every unit
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const kinds = awardsFor(term);

  // Numbering runs over every recipient in the college for this session and semester (by name),
  // so a lecturer's certificate number stays the same whatever filter is used to print it.
  const [everyone, subjectRows, director] = await Promise.all([
    lecturerAwards(session, term, undefined, null),
    q<{ code: string; unit: string | null }>(`select code, unit from subject`),
    q<{ name: string }>(`select name from staff where active and role = 'management' and code = 'PGRH' limit 1`),
  ]);
  const unitOf = new Map(subjectRows.map((s) => [s.code, s.unit]));
  // "Matematik (SM)": unit name, then the subject code.
  const subjectLabel = (code: string) => (unitOf.get(code) ? `${title(unitOf.get(code)!)} (${code})` : code);
  const won = everyone.filter(hasAward);
  const people = [...new Map(won.map((r) => [r.staff_id, { code: r.code, name: r.name, id: r.staff_id }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, "ms"));
  const ses = session.replace(/\D/g, "");
  // Two sijil per lecturer at most: Emas / Opal / Amethyst, then Sapphire. A lecturer with only one kind gets only that one.
  // Each kind is numbered in its own series (".../001" and ".../S001"), so a number stays the same whatever filter is used.
  const mainKinds = kinds.filter((k) => k !== "sapphire");
  const build = (sap: boolean) => {
    const ks: AwardKind[] = sap ? ["sapphire"] : mainKinds;
    const who = people.filter((p) => won.some((r) => r.staff_id === p.id && ks.some((k) => r[k])));
    return new Map(who.map((p, i): [number, Cert] => [p.id, {
      no: `xpro/${ses}/S${term}/${sap ? "S" : ""}${String(i + 1).padStart(3, "0")}`, code: p.code, name: p.name, sap,
      ...linesFor(won.filter((r) => r.staff_id === p.id), ks, term, subjectLabel),
    }]));
  };
  const mainCerts = build(false), sapCerts = build(true);
  const certsAll: Cert[] = people.flatMap((p) => [mainCerts.get(p.id), sapCerts.get(p.id)].filter((c): c is Cert => !!c));

  // Scope: every unit (kept so the page can be narrowed later). Filters, as on XPRO: sistem, subjek, jurusan.
  // They choose whose certificates are shown; each certificate still lists all of that lecturer's awards.
  const scopedAll = everyone.filter((r) => !units || units.includes(unitOf.get(r.subject) ?? ""));
  const subjects = [...new Set(scopedAll.map((r) => r.subject))].sort();
  const sistems = SISTEM_ORDER.filter((s) => scopedAll.some((r) => r.aliran_label === s));
  const jurs = JURUSAN_ORDER.filter((j) => scopedAll.some((r) => r.sap.some((c) => c.jurusan === j)));
  const sis = pick(sp.sis, sistems);
  const sub = pick(sp.sub, subjects);
  const jr = pick(sp.jur, jurs);
  const matched = byJurusan(scopedAll.filter((r) => (!sis || picks(sis).includes(r.aliran_label)) && (!sub || picks(sub).includes(r.subject))), jr).filter(hasAward);
  const inScope = new Set(matched.map((r) => r.code));
  const bySub = certsAll.filter((c) => inScope.has(c.code));
  const lecturers = [...new Map(bySub.map((c) => [c.code, c])).values()];
  const code = bySub.some((c) => c.code === sp.code) ? sp.code! : "";
  const certs = bySub.filter((c) => !code || c.code === code);
  const nSap = certs.filter((c) => c.sap).length;
  const nPeople = new Set(certs.map((c) => c.code)).size;

  const exam = term === 1 ? "PSPM Semester I / III" : "PSPM Semester II / IV";
  const examShort = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";
  const signer = director[0]?.name ?? "";
  const qs = (p: Partial<Search>) => new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sis, sub, jur: jr, code, ...p }).filter(([, v]) => v)) as Record<string, string>).toString();
  const link = (p: Partial<Search>) => `/sijil?${qs(p)}`;
  const scope = [sub ? `Subjek ${named(sub)}` : "", sis ? named(sis, (x) => SISTEM[x]) : "", jr ? `Jurusan ${named(jr, jur)}` : ""].filter(Boolean).join(" · ");
  const XBTN = "flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-3 text-sm font-semibold text-kgold hover:bg-navy-800 sm:justify-start sm:px-4 sm:py-2.5";

  return (
    <>
      <style>{`@media print { @page { size: A4 portrait; margin: 0; } html, body { background: #fff !important; } }`}</style>
      <div className="no-print">
        <PageHeader title="Sijil"
          sub={<>Untuk JK Sijil. Sehingga dua sijil bagi setiap pensyarah penerima anugerah XPRO (Emas / Opal / Amethyst, dan Sapphire), semua unit. A4 menegak, satu muka surat setiap sijil. {exam}.</>}>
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
      </div>
      <div className="no-print mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <PrintButton bare className={XBTN} label={code ? "Download sijil" : "Download semua sijil"} />
          <Link href={`/sijil/senarai?${qs({ code: "" })}`} target="_blank" rel="noopener" className={XBTN}>
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></svg><span>Senarai penerima</span>
          </Link>
        </div>
        <p className="text-sm text-muted"><b className="text-navy-900">{certs.length}</b> sijil untuk {nPeople} pensyarah ({certs.length - nSap} Emas / Opal{term === 2 ? " / Amethyst" : ""}, {nSap} Sapphire){scope ? ` · ${scope}` : ""}{code ? "" : ", satu muka surat setiap sijil"}. {examShort}.{!signer && <span className="ml-2 text-kred-700">Nama Pengarah (kod PGRH) belum ada dalam Pengguna.</span>}</p>
        {lecturers.length > 1 && (
          <details className="rounded-xl border border-line bg-white p-3 text-sm">
            <summary className="cursor-pointer font-medium text-navy-900">Pilih seorang pensyarah {code && `(${code})`}</summary>
            <div className="mt-2 flex flex-wrap gap-1">
              <Link href={link({ code: "" })} className={`rounded-full border px-2.5 py-1 text-xs ${!code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>Semua</Link>
              {lecturers.map((c) => <Link key={c.code} href={link({ code: c.code })} title={c.name} className={`rounded-full border px-2.5 py-1 text-xs ${c.code === code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>{c.code}</Link>)}
            </div>
          </details>
        )}
      </div>

      {!certs.length ? <Empty>Tiada penerima anugerah untuk pilihan ini.</Empty> : (
        <div className="space-y-6 overflow-x-auto pb-2 print:space-y-0 print:overflow-visible print:pb-0">
          {certs.map((c) => <Certificate key={c.no} c={c} session={session} exam={exam} signer={signer} />)}
        </div>
      )}
    </>
  );
}

function Certificate({ c, session, exam, signer }: { c: Cert; session: string; exam: string; signer: string }) {
  // Spacing tightens as the award list grows so the signature stays inside the frame. Since the split into two sijil
  // the most lines on one sijil is 4 (Emas / Opal / Amethyst) or 5 (Sapphire), so the full spacing is used; the tiers stay as a safety net.
  const n = c.lines.length + (c.sap ? 2 : 0); // the Sapphire heading takes about two lines
  const tier = n >= 9 ? 2 : n >= 6 ? 1 : 0;
  const sp = (a: number, b: number, d: number) => `${[a, b, d][tier]}mm`;
  const serif = "'Bricolage Grotesque Variable', sans-serif";
  return (
    <section data-code={c.code} className="cert mx-auto overflow-hidden bg-white shadow-sm print:shadow-none" style={{ width: "210mm", height: "297mm", breakAfter: "page", position: "relative", color: "#1b2266" }}>
      {/* background art: navy and gold ribbons, gold line waves */}
      <CertDecor uid={c.code} />
      {/* frame: navy band, gold rule, fine inner line */}
      <div style={{ position: "absolute", inset: "7mm", border: "3.2mm solid #1b2266" }} />
      <div style={{ position: "absolute", inset: "11.6mm", border: "0.7mm solid #c9a227" }} />
      <div style={{ position: "absolute", inset: "13.4mm", border: "0.25mm solid #c9a227", opacity: 0.6 }} />

      <div style={{ position: "absolute", inset: "28mm 24mm 26mm", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" style={{ width: "28mm", height: "28mm" }} />
        <p style={{ marginTop: "4mm", fontSize: "13pt", fontWeight: 700, letterSpacing: "0.12em" }}>KOLEJ MATRIKULASI KEDAH</p>
        <p style={{ marginTop: "0.5mm", fontSize: "8pt", letterSpacing: "0.14em", color: "#4a5190" }}>KEMENTERIAN PENDIDIKAN MALAYSIA</p>

        <h2 style={{ marginTop: sp(14, 10, 8), fontFamily: "'Cinzel Variable', serif", fontWeight: 700, fontSize: "33pt", lineHeight: 1.1, letterSpacing: "0.04em", color: "#1b2266" }}>Sijil Pencapaian</h2>
        <div style={{ marginTop: "5mm", width: "50mm", borderTop: "0.9mm solid #c9a227" }} />

        <p style={{ marginTop: sp(12, 9, 7), fontSize: "12pt", color: "#3c4383" }}>Dengan ini disahkan bahawa</p>
        <p style={{ marginTop: "5mm", fontFamily: serif, fontWeight: 700, fontSize: c.name.length > 34 ? "18pt" : "21pt", lineHeight: 1.2, maxWidth: "160mm" }}>{c.name}</p>
        <p style={{ marginTop: sp(5, 4, 3), fontSize: "12pt", color: "#3c4383" }}>pensyarah bagi subjek</p>
        <p style={{ marginTop: "1.5mm", fontSize: "13pt", fontWeight: 700, color: "#1b2266", maxWidth: "150mm" }}>{c.subjects.join(" dan ")}</p>
        <p style={{ marginTop: "1mm", fontSize: "13pt", fontWeight: 700, color: "#1b2266" }}>{exam.replace(" / ", "/")} Sesi {session}</p>
        <p style={{ marginTop: "1.5mm", fontSize: "12pt", color: "#3c4383" }}>telah menerima anugerah berikut</p>

        {/* Sapphire sijil: the award and its reason once, as a heading, then one line per jurusan. */}
        {c.sap && (
          <div style={{ marginTop: sp(8, 6, 5), display: "flex", alignItems: "center", gap: "2.5mm" }}>
            <AwardIcon kind="sapphire" className="h-[6.5mm] w-[6.5mm] shrink-0" />
            <span style={{ fontSize: "13pt", fontWeight: 700, color: "#1b2266" }}>Sapphire · {REASON.sapphire}</span>
          </div>
        )}
        {/* The list is always 11pt. It may run 5mm wider than the text column on each side; a longer line
            (for example a lecturer with more than one subject) continues on a second line under the text, not the marker. */}
        <ul style={{ marginTop: c.sap ? "4mm" : sp(8, 6, 5), display: "flex", flexDirection: "column", gap: sp(3, 2, 1.2), textAlign: "left", fontSize: "11pt", fontWeight: 600, width: "max-content", maxWidth: "172mm" }}>
          {c.lines.map((l, i) => (
            <li key={i} style={{ display: "flex", alignItems: "center", gap: "2.5mm" }}>
              {c.sap
                ? <span aria-hidden style={{ width: "5mm", textAlign: "center", color: "#c9a227", fontSize: "8pt", flexShrink: 0 }}>◆</span>
                : <AwardIcon kind={l.kind} className="h-[5mm] w-[5mm] shrink-0" />}
              <span>{l.text}</span>
            </li>
          ))}
        </ul>

        <div style={{ marginTop: sp(10, 6, 5), lineHeight: 1.55, maxWidth: "150mm" }}>
          <p style={{ fontSize: "13pt", fontWeight: 700, color: "#8a6d10" }}>Tahniah di atas kecemerlangan!</p>
          <p style={{ marginTop: "1mm", fontSize: "10pt", color: "#3c4383" }}>Semoga terus menjadi pemangkin kemenjadian pelajar<br />dan inspirasi kepada seluruh warga Kolej Matrikulasi Kedah.</p>
        </div>

        <div style={{ marginTop: "auto", width: "80mm", textAlign: "center", fontSize: "9.5pt", color: "#3c4383" }}>
          <div style={{ height: sp(16, 10, 8) }} />
          <div style={{ borderTop: "0.3mm solid #1b2266" }} />
          <p style={{ marginTop: "2mm", fontSize: "11pt", fontWeight: 700, color: "#1b2266" }}>{signer || "\u00a0"}</p>
          <p>Pengarah</p>
          <p>Kolej Matrikulasi Kedah</p>
        </div>
      </div>
    </section>
  );
}
