import { requireUser } from "@/lib/session";
import { q } from "@/lib/db";
import ImportForm from "./ImportForm";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requireUser(["admin"]);
  const logs = await q<{ at: string; by_user: string; kind: string; summary: Record<string, unknown> }>(
    `select at, by_user, kind, summary from import_log order by at desc limit 10`);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Import data</h1>
        <p className="mt-1 text-sm text-slate-500">
          Muat naik fail seperti yang diterima. Sistem akan pratonton dahulu, kemudian anda sahkan untuk simpan.
          Muat naik semula fail yang sama akan mengemas kini rekod, bukan menduplikasi.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <ImportForm
          kind="master"
          title="1 · Dataset induk (DATASET_MAD)"
          help="Profil pelajar (REF 1), TOV (helaian A), kelas (REF 3), pensyarah × kelas (REF 4), penanda aras BMKPM (REF 5)."
          needsSession
        />
        <ImportForm
          kind="pspm"
          title="2 · Keputusan PSPM (BMKPM)"
          help="Fail result_pspm Sem I/III atau Sem II/IV. Satu helaian bagi setiap aliran. Subjek W tidak diambil kira."
        />
      </div>

      <div className="card">
        <h2 className="font-semibold">Sejarah import</h2>
        <table className="tbl mt-3">
          <thead><tr><th>Masa</th><th>Oleh</th><th>Jenis</th><th>Ringkasan</th></tr></thead>
          <tbody>
            {logs.map((l, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap">{new Date(l.at).toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur" })}</td>
                <td>{l.by_user}</td>
                <td>{l.kind === "pspm_result" ? "Keputusan PSPM" : "Dataset induk"}</td>
                <td className="text-xs text-slate-500">
                  {l.kind === "pspm_result"
                    ? `${l.summary.session} · ${l.summary.students} pelajar · ${l.summary.results} gred`
                    : `${l.summary.session} · ${l.summary.profiles} profil · ${l.summary.tov} TOV · ${l.summary.lecturers} pensyarah`}
                </td>
              </tr>
            ))}
            {!logs.length && <tr><td colSpan={4} className="text-slate-400">Belum ada import.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
