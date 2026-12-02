import { requireUser, currentSession } from "@/lib/session";
import Chat from "./Chat";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  await requireUser(["admin", "management"]);
  const session = await currentSession();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Pembantu AI</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tanya soalan tentang data sesi {session}. Jawapan dikira daripada data laman ini sahaja; semak angka penting di halaman analisis.
          Untuk Admin dan Pengurusan buat masa ini.
        </p>
      </div>
      <Chat />
    </div>
  );
}
