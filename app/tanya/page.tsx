import { requireUser, realUser } from "@/lib/session";
import { PageHeader, ScopeNote } from "@/components/ui";
import { aiReady } from "@/lib/tanya/ai";
import { DAILY_LIMIT } from "@/lib/tanya/run";
import TanyaClient from "./TanyaClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tanya data" };

/** Tanya data: ask a question about the data in Malay; the AI writes the query, KAAS runs it within the user's own view. */
export default async function TanyaPage() {
  const user = await requireUser();
  const admin = (await realUser())?.role === "admin";
  const staffOk = user.role !== "akses_pelajar";
  const examples = [
    "Peratus lulus setiap subjek dalam PSPM1 sesi ini",
    "Purata NG setiap kelas SDS bagi subjek SM, PSPM1",
    "Bandingkan purata NG KMK dengan BMKPM bagi setiap subjek, semester 1",
    "Purata PNGS setiap sistem mengikut sesi",
    "Bilangan pelajar gagal Diagnostik 2 ikut subjek, semester 1",
    ...(user.role === "lecturer" ? ["Peratus pelajar saya yang capai sasaran, ikut kelas dan subjek"] : []),
    ...(staffOk && user.role !== "lecturer" ? ["Purata lonjakan setiap pensyarah yang saya boleh lihat, PSPM1"] : []),
  ];
  return (
    <div>
      <PageHeader title="Tanya data"
        sub="Tanya soalan tentang keputusan, PNGS, diagnostik atau TOV dalam Bahasa Melayu. AI menulis pertanyaan, KAAS menjalankannya dan memaparkan jadual serta carta. Jawapan dihadkan kepada data yang anda boleh lihat di laman lain." />
      {aiReady() ? (
        <TanyaClient examples={examples} limit={DAILY_LIMIT} />
      ) : (
        <ScopeNote>
          <p className="font-semibold">Tanya data belum diaktifkan.</p>
          {admin ? (
            <p className="mt-1">Tambah pemboleh ubah <code>ANTHROPIC_API_KEY</code> (kunci API daripada Claude Console) dalam Vercel → Project → Settings → Environment Variables, kemudian deploy semula. Pilihan: <code>ANTHROPIC_MODEL</code> untuk menukar model AI, <code>TANYA_HAD_SEHARI</code> untuk had soalan sehari setiap pengguna.</p>
          ) : (
            <p className="mt-1">Kunci API untuk AI belum ditetapkan. Hubungi admin KAAS.</p>
          )}
        </ScopeNote>
      )}
    </div>
  );
}
