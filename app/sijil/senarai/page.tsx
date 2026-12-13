import Link from "next/link";
import { requireUser, currentSession, canSijil } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { lecturerAwards, awardsFor, hasAward, byJurusan, jur, JURUSAN_ORDER, awardLabels, AWARD_NAME, SISTEM, SISTEM_ORDER } from "@/lib/awards";
import { Restricted, Empty } from "@/components/ui";
import { pick, pickIf, picks, named } from "@/lib/multi";
import { PrintButton } from "@/components/charts";
import AutoPrint from "@/app/kecemerlangan/cetak/AutoPrint";

export const dynamic = "force-dynamic";
export const metadata = { title: "Senarai penerima anugerah XPRO" };

/** Official list of XPRO award recipients (KMK letterhead), every unit; JK Sijil, Admin and Pengurusan only. Ready to save as PDF. */
export default async function XproRecipients({ searchParams }: { searchParams: Promise<{ session?: string; t?: string; sis?: string | string[]; sub?: string | string[]; jur?: string | string[] }> }) {
  const user = await requireUser();
  if (!canSijil(user)) return <Restricted title="Senarai penerima" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK Sijil, pentadbir dan pengurusan. Minta admin melantik anda ke JK Sijil di halaman Pengguna.</Restricted>;
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const units = null as string[] | null; // every unit
  const all = await lecturerAwards(session, term, undefined, units);
  const sis = pick(sp.sis, SISTEM_ORDER);
  const sub = pickIf(sp.sub, (x) => all.some((r) => r.subject === x));
  const kinds = awardsFor(term);
  const jr = pick(sp.jur, JURUSAN_ORDER);
  const rows = byJurusan(all.filter((r) => (!sis || picks(sis).includes(r.aliran_label)) && (!sub || picks(sub).includes(r.subject))), jr)
    .map((r) => (jr ? { ...r, emas: false, opal: false, amethyst: false } : r)) // a jurusan choice leaves Sapphire only, as on the sijil
    .filter(hasAward);
  const exam = term === 1 ? "PSPM Semester I / III" : "PSPM Semester II / IV";
  const scope = [sub ? `Subjek ${named(sub)}` : units ? `Unit ${units.join(", ")}` : "Semua subjek", sis ? named(sis, (x) => SISTEM[x]) : "Semua sistem", jr ? `Jurusan ${named(jr, jur)}` : ""].filter(Boolean).join(" · ");
  const back = `/sijil?${new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), sis, sub, jur: jr }).filter(([, v]) => v)))}`;

  return (
    <>
      <style>{`@media print { @page { size: A4 portrait; margin: 12mm; } }`}</style>
      <AutoPrint />
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <Link href={back} className="text-sm font-medium text-navy-700 hover:underline">← Sijil</Link>
        <PrintButton label="Download senarai penerima" />
      </div>

      <article className="mx-auto max-w-[190mm] bg-white px-6 py-8 text-black sm:px-10 print:max-w-none print:p-0">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" width={64} height={64} loading="eager" className="mx-auto h-16 w-16" />
          <p className="mt-2 text-xl tracking-wide">KOLEJ MATRIKULASI KEDAH</p>
          <p className="text-[10px] tracking-wide">KEMENTERIAN PENDIDIKAN MALAYSIA</p>
          <h1 className="mt-2 text-2xl font-extrabold">SENARAI PENERIMA ANUGERAH XPRO</h1>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
          <dt className="text-right">Sesi :</dt><dd>{session}</dd>
          <dt className="text-right">Peperiksaan :</dt><dd>{exam}</dd>
          <dt className="text-right">Skop :</dt><dd>{scope}</dd>
          <dt className="text-right">Anugerah :</dt><dd>{kinds.map((k) => AWARD_NAME[k]).join(", ")}</dd>
        </dl>

        {!rows.length ? <div className="mt-6"><Empty>Tiada penerima untuk pilihan ini.</Empty></div> : (
          <table className="official mt-6 w-[99.5%] table-fixed text-[13px] print:text-[11px]">
            <colgroup><col className="w-[6%]" /><col className="w-[34%]" /><col className="w-[15%]" /><col className="w-[8%]" /><col className="w-[9%]" /><col className="w-[28%]" /></colgroup>
            <thead><tr className="font-bold">
              <th className="w-10 text-center">Bil</th><th className="text-left">Pensyarah</th><th className="text-left">Unit</th>
              <th className="text-center">Subjek</th><th className="text-center">Sistem</th><th className="text-left">Anugerah</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.code + r.subject + r.aliran_label} className="break-inside-avoid">
                  <td className="text-center">{i + 1}</td>
                  <td>{r.name}</td>
                  <td>{r.unit}</td>
                  <td className="text-center">{r.subject}</td>
                  <td className="whitespace-nowrap text-center">{SISTEM[r.aliran_label]}</td>
                                    <td className="break-words">{awardLabels(r, kinds).map((a) => <div key={a}>{a}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-4 text-[10px] text-gray-600">
          Sapphire dinilai bagi setiap jurusan; nombor selepas # ialah kedudukan min NG pensyarah bagi pelajar jurusan itu dalam subjek dan sistem yang sama (seri berkongsi kedudukan).
          Dijana {new Date().toLocaleDateString("ms-MY", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "long" })} melalui KMK Academic Analytics.
        </p>
      </article>
    </>
  );
}
