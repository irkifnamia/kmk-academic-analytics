import Link from "next/link";
import { q } from "@/lib/db";
import { requireUser, currentSession, canSijil, canBoard } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, awardsFor, hasAward, jur, AWARD_NAME, SISTEM, type AwardKind, type AwardRow } from "@/lib/awards";
import { AwardIcon } from "@/components/AwardBadge";
import { PrintButton } from "@/components/charts";
import { Empty, Restricted } from "@/components/ui";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/cinzel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sijil XPRO · JK Sijil" };

type Search = { session?: string; t?: string; sub?: string; code?: string };
type Line = { kind: AwardKind; text: string };
type Cert = { no: string; code: string; name: string; lines: Line[] };

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** One line per award won: "Anugerah Emas · SP (Fizik) · SDS"; Sapphire per jurusan. */
function linesFor(rows: AwardRow[], kinds: AwardKind[], unitOf: Map<string, string | null>): Line[] {
  const out: Line[] = [];
  for (const k of kinds) {
    for (const r of rows) {
      if (!r[k]) continue;
      const subj = `${r.subject}${unitOf.get(r.subject) ? ` (${title(unitOf.get(r.subject)!)})` : ""} · ${SISTEM[r.aliran_label] ?? r.aliran_label}`;
      if (k === "sapphire") for (const c of r.sap.filter((c) => c.won)) out.push({ kind: k, text: `Anugerah Sapphire · ${subj} · Jurusan ${jur(c.jurusan)}` });
      else out.push({ kind: k, text: `Anugerah ${AWARD_NAME[k]} · ${subj}` });
    }
  }
  return out;
}

/** JK Sijil: one printable certificate per lecturer listing all of that lecturer's XPRO awards for the semester, every unit. */
export default async function XproCertificates({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canSijil(user)) return <Restricted title="Sijil XPRO" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK Sijil, pentadbir dan pengurusan. Minta admin melantik anda ke JK Sijil di halaman Pengguna.</Restricted>;
  const units = null as string[] | null; // JK Sijil, Admin and Pengurusan: every unit
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const kinds = awardsFor(term);

  // Numbering runs over every recipient in the college for this session and semester (by name),
  // so a lecturer's certificate number stays the same whatever filter is used to print it.
  const [everyone, subjects, director] = await Promise.all([
    lecturerAwards(session, term, undefined, null),
    q<{ code: string; unit: string | null }>(`select code, unit from subject`),
    q<{ name: string }>(`select name from staff where active and role = 'management' and code = 'PGRH' limit 1`),
  ]);
  const unitOf = new Map(subjects.map((s) => [s.code, s.unit]));
  const won = everyone.filter(hasAward);
  const people = [...new Map(won.map((r) => [r.staff_id, { code: r.code, name: r.name, id: r.staff_id }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, "ms"));
  const ses = session.replace(/\D/g, "");
  const certsAll: Cert[] = people.map((p, i) => ({
    no: `xpro/${ses}/S${term}/${String(i + 1).padStart(3, "0")}`, code: p.code, name: p.name,
    lines: linesFor(won.filter((r) => r.staff_id === p.id), kinds, unitOf),
  }));

  // Scope: every unit (kept as a filter so the page can be narrowed later)
  const inScope = new Set(won.filter((r) => !units || units.includes(unitOf.get(r.subject) ?? "")).map((r) => r.code));
  const scoped = certsAll.filter((c) => inScope.has(c.code));
  const subjectsIn = [...new Set(won.filter((r) => inScope.has(r.code)).map((r) => r.subject))].sort();
  const sub = subjectsIn.includes(sp.sub ?? "") ? sp.sub! : "";
  const bySub = sub ? scoped.filter((c) => won.some((r) => r.code === c.code && r.subject === sub)) : scoped;
  const code = bySub.some((c) => c.code === sp.code) ? sp.code! : "";
  const certs = bySub.filter((c) => !code || c.code === code);

  const exam = term === 1 ? "PSPM Semester I / III" : "PSPM Semester II / IV";
  const signer = director[0]?.name ?? "";
  const link = (p: Partial<Search>) => `/sijil?${new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sub, code, ...p }).filter(([, v]) => v)) as Record<string, string>)}`;
  const seg = "rounded-lg px-3 py-1.5 text-center text-sm font-medium";

  return (
    <>
      <style>{`@media print { @page { size: A4 portrait; margin: 0; } html, body { background: #fff !important; } }`}</style>
      <div className="no-print mb-4 space-y-3">
        {canBoard(user, "xpro") && <Link href={`/xpro?session=${encodeURIComponent(session)}&t=${term}`} className="text-sm font-medium text-navy-700 hover:underline">← XPRO</Link>}
        <h1 className="text-2xl font-bold text-navy-900">Sijil XPRO</h1>
        <p className="text-sm text-muted">Untuk JK Sijil. Satu sijil bagi setiap pensyarah, menyenaraikan semua anugerah XPRO yang diterima. A4 menegak, satu muka surat setiap sijil. Senarai penerima rasmi juga boleh dimuat turun di sini.</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1">
            {[1, ...(hasT2 ? [2] : [])].map((t) => <Link key={t} href={link({ t: String(t), code: "", sub: "" })} className={`${seg} ${t === term ? "bg-navy-900 text-white" : "text-muted"}`}>Semester {t === 1 ? "1 / 3" : "2 / 4"}</Link>)}
          </div>
          {subjectsIn.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {["", ...subjectsIn].map((s) => <Link key={s || "all"} href={link({ sub: s, code: "" })} className={`rounded-full border px-3 py-1 text-xs font-medium ${s === sub ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-800"}`}>{s || "Semua subjek"}</Link>)}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-3">
          <p className="text-sm"><b className="text-navy-900">{certs.length}</b> sijil{code ? "" : ", satu muka surat setiap sijil"}.{!signer && <span className="ml-2 text-kred-700">Nama Pengarah (kod PGRH) belum ada dalam Pengguna.</span>}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/sijil/senarai?${new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sub }).filter(([, v]) => v)))}`} target="_blank" rel="noopener" className="btn-ghost">Senarai penerima</Link>
            <PrintButton label={code ? "Download sijil" : "Download semua sijil"} />
          </div>
        </div>
        {bySub.length > 1 && (
          <details className="rounded-xl border border-line bg-white p-3 text-sm">
            <summary className="cursor-pointer font-medium text-navy-900">Pilih seorang pensyarah {code && `(${code})`}</summary>
            <div className="mt-2 flex flex-wrap gap-1">
              <Link href={link({ code: "" })} className={`rounded-full border px-2.5 py-1 text-xs ${!code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>Semua</Link>
              {bySub.map((c) => <Link key={c.code} href={link({ code: c.code })} title={c.name} className={`rounded-full border px-2.5 py-1 text-xs ${c.code === code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>{c.code}</Link>)}
            </div>
          </details>
        )}
      </div>

      {!certs.length ? <Empty>Tiada penerima anugerah untuk pilihan ini.</Empty> : (
        <div className="space-y-6 overflow-x-auto pb-2 print:space-y-0 print:overflow-visible print:pb-0">
          {certs.map((c) => <Certificate key={c.code} c={c} session={session} exam={exam} signer={signer} />)}
        </div>
      )}
    </>
  );
}

function Certificate({ c, session, exam, signer }: { c: Cert; session: string; exam: string; signer: string }) {
  const many = c.lines.length > 6;
  const serif = "'Bricolage Grotesque Variable', sans-serif";
  return (
    <section data-code={c.code} className="cert mx-auto overflow-hidden bg-white shadow-sm print:shadow-none" style={{ width: "210mm", height: "297mm", breakAfter: "page", position: "relative", color: "#1b2266" }}>
      {/* frame: navy band, gold rule, fine inner line */}
      <div style={{ position: "absolute", inset: "7mm", border: "3.2mm solid #1b2266" }} />
      <div style={{ position: "absolute", inset: "11.6mm", border: "0.7mm solid #c9a227" }} />
      <div style={{ position: "absolute", inset: "13.4mm", border: "0.25mm solid #c9a227", opacity: 0.6 }} />
      {/* corner orbits from the KMK mark */}
      <svg viewBox="0 0 200 200" style={{ position: "absolute", right: "14mm", top: "14mm", width: "58mm", opacity: 0.13 }} aria-hidden>
        <ellipse cx="200" cy="0" rx="150" ry="70" transform="rotate(-30 200 0)" fill="none" stroke="#c9a227" strokeWidth="2.5" />
        <ellipse cx="200" cy="0" rx="120" ry="45" transform="rotate(-10 200 0)" fill="none" stroke="#1b2266" strokeWidth="2" />
      </svg>
      <svg viewBox="0 0 200 200" style={{ position: "absolute", left: "14mm", bottom: "14mm", width: "58mm", opacity: 0.13 }} aria-hidden>
        <ellipse cx="0" cy="200" rx="150" ry="70" transform="rotate(-30 0 200)" fill="none" stroke="#c9a227" strokeWidth="2.5" />
        <ellipse cx="0" cy="200" rx="120" ry="45" transform="rotate(-10 0 200)" fill="none" stroke="#1b2266" strokeWidth="2" />
      </svg>

      <div style={{ position: "absolute", inset: "28mm 24mm 26mm", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" style={{ width: "28mm", height: "28mm" }} />
        <p style={{ marginTop: "4mm", fontSize: "13pt", fontWeight: 700, letterSpacing: "0.12em" }}>KOLEJ MATRIKULASI KEDAH</p>
        <p style={{ marginTop: "0.5mm", fontSize: "8pt", letterSpacing: "0.14em", color: "#4a5190" }}>KEMENTERIAN PENDIDIKAN MALAYSIA</p>

        <h2 style={{ marginTop: many ? "10mm" : "14mm", fontFamily: "'Cinzel Variable', serif", fontWeight: 700, fontSize: "33pt", lineHeight: 1.1, letterSpacing: "0.04em", color: "#1b2266" }}>Sijil Pencapaian</h2>
        <div style={{ marginTop: "5mm", width: "50mm", borderTop: "0.9mm solid #c9a227" }} />

        <p style={{ marginTop: many ? "9mm" : "12mm", fontSize: "12pt", color: "#3c4383" }}>Dengan ini disahkan bahawa</p>
        <p style={{ marginTop: "5mm", fontFamily: serif, fontWeight: 700, fontSize: c.name.length > 34 ? "18pt" : "21pt", lineHeight: 1.2, maxWidth: "160mm" }}>{c.name}</p>
        <p style={{ marginTop: "5mm", fontSize: "12pt", lineHeight: 1.5, color: "#3c4383", maxWidth: "150mm" }}>
          telah menerima anugerah berikut bagi peperiksaan
        </p>
        <p style={{ marginTop: "1.5mm", fontSize: "13pt", fontWeight: 700, color: "#1b2266" }}>{exam}, Sesi {session}</p>

        <ul style={{ marginTop: many ? "6mm" : "8mm", display: "flex", flexDirection: "column", gap: many ? "2mm" : "3mm", textAlign: "left", fontSize: many ? "10pt" : "11pt", fontWeight: 600 }}>
          {c.lines.map((l, i) => (
            <li key={i} style={{ display: "flex", alignItems: "center", gap: "2.5mm" }}><AwardIcon kind={l.kind} className="h-[5mm] w-[5mm] shrink-0" />{l.text}</li>
          ))}
        </ul>

        <div style={{ marginTop: many ? "6mm" : "10mm", lineHeight: 1.55, maxWidth: "150mm" }}>
          <p style={{ fontSize: "13pt", fontWeight: 700, color: "#8a6d10" }}>Tahniah di atas kecemerlangan!</p>
          <p style={{ marginTop: "1mm", fontSize: "11pt", color: "#3c4383" }}>Semoga terus menjadi pemangkin kemenjadian pelajar dan inspirasi<br />kepada seluruh warga Kolej Matrikulasi Kedah.</p>
        </div>

        <div style={{ marginTop: "auto", width: "80mm", textAlign: "center", fontSize: "9.5pt", color: "#3c4383" }}>
          <div style={{ height: many ? "12mm" : "16mm" }} />
          <div style={{ borderTop: "0.3mm solid #1b2266" }} />
          <p style={{ marginTop: "2mm", fontSize: "11pt", fontWeight: 700, color: "#1b2266" }}>{signer || "\u00a0"}</p>
          <p>Pengarah</p>
          <p>Kolej Matrikulasi Kedah</p>
        </div>
      </div>
    </section>
  );
}
