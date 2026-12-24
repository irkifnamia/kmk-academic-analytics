import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { q, dataChanged } from "@/lib/db";
import { DATASETS } from "@/lib/importers/datasets";
import DatasetCard from "./DatasetCard";
import DiagCard from "./DiagCard";
import { REFRESH_SQL } from "@/lib/lecturers";

import { Orbit } from "@/components/ui";
import { DiagStatusPanel, type DiagStatusSearch } from "@/components/DiagStatusPanel";
import RankTabs, { type RankPanel } from "@/components/RankTabs";
import { isDemo, isRealSession, SESSION_ORDER } from "@/lib/sessionName";
import { teachingSnapshot, logTeachingChanges } from "@/lib/classLog";
export const dynamic = "force-dynamic";

async function createSession(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const code = String(formData.get("code") ?? "").trim();
  if (!isRealSession(code)) redirect("/admin/data?e=fmt");
  await q(`insert into academic_session(code) values ($1) on conflict do nothing`, [code]);
  dataChanged();
  redirect(`/admin/data?s=${encodeURIComponent(code)}`);
}

async function makeCurrent(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const code = String(formData.get("code"));
  if (isDemo(code)) return;   // the demo session is never the default session
  await q(`update academic_session set is_current = (code = $1)`, [code]);
  dataChanged();
  revalidatePath("/admin/data");
}

async function copyTeaching(formData: FormData) {
  "use server";
  const u = await requireUser(["admin"]);
  const s = String(formData.get("code"));
  const exec = (sql: string, params: unknown[]) => q<Record<string, unknown>>(sql, params);
  const before = await teachingSnapshot(exec, s, [2]);
  await q(`delete from teaching where session = $1 and term = 2`, [s]);
  const r = await q<{ n: number }>(
    `with ins as (insert into teaching(session, term, class, subject, staff_id)
                  select session, 2, class, subject, staff_id from teaching where session = $1 and term = 1
                  returning 1) select count(*)::int n from ins`, [s]);
  await logTeachingChanges(exec, s, [2], before, `Salin Sem 1 → Sem 2 (${u.code})`);
  for (const sql of REFRESH_SQL) await q(sql);
  await q(`insert into import_log(session, dataset, file_name, by_user, rows, summary) values ($1,'mengajar','(salin Sem 1 → Sem 2)',$2,$3,'{}')`,
    [s, u.code, r[0].n]);
  dataChanged();
  revalidatePath("/admin/data");
}

// Short tab names; the card inside keeps the full title
const TAB: Record<string, string> = {
  pelajar: "Pelajar", spm: "Keputusan SPM", pensyarah: "Pensyarah", mengajar: "Pensyarah × kelas",
  pspm1: "PSPM Sem I & III", pspm2: "PSPM Sem II & IV", bmkpm: "Min BMKPM", glam: "Peserta GLAM", rujukan: "Rujukan",
};

export default async function DataPage({ searchParams }: { searchParams: Promise<{ s?: string; e?: string; t?: string } & DiagStatusSearch> }) {
  const user = await requireUser(["admin", "ketua_unit", "lecturer"]);
  const sp = await searchParams;
  const sessions = await q<{ code: string; is_current: boolean }>(`select code, is_current from academic_session order by ${SESSION_ORDER}`);
  const session = sp.s ?? sessions.find((s) => s.is_current)?.code ?? sessions[0]?.code ?? "";

  // Diagnostic marks already saved, within what this user may upload
  const diagStatus = Object.fromEntries((await q<{ k: string; n: number }>(
    `select d.term || '-' || d.test k, count(*)::int n from diagnostic d join subject sub on sub.code = d.subject
     join enrolment e on e.session = d.session and e.term = d.term and e.matric = d.matric
     where d.session = $1 and ($2 = 'admin' or ($2 = 'ketua_unit' and sub.unit = $3)
       or ($2 = 'lecturer' and exists (select 1 from teaching t where t.session = d.session and t.term = d.term and t.class = e.class and t.subject = d.subject and t.staff_id = $4)))
     group by 1`, [session, user.role, user.unit ?? "", user.id])).map((r) => [r.k, r.n]));
  const diagScope = user.role === "admin" ? "Admin boleh memuat naik untuk semua kelas dan subjek."
    : user.role === "ketua_unit" ? `Anda boleh memuat naik untuk semua kelas bagi subjek unit ${user.unit}.`
    : "Anda boleh memuat naik untuk kelas dan subjek yang anda ajar sahaja.";

  // Semak status markah under the upload card: the same Status markah as Diagnostik, same scope
  const diagPanel = (keep: Record<string, string>) => <DiagStatusPanel user={user} session={session} sp={sp} base="/admin/data" keep={keep} />;

  if (user.role !== "admin") {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="page-title">Muat naik diagnostik</h1><Orbit />
          <p className="mt-1 text-sm text-muted">Muat turun templat, isi markah, kemudian muat naik fail Excel atau CSV. Semak status markah di bawah untuk melihat kelas yang sudah lengkap.</p>
        </div>
        <div className="max-w-2xl"><DiagCard session={session} scope={diagScope} status={diagStatus} /></div>
        {diagPanel(sp.s ? { s: session } : {})}
      </div>
    );
  }

  const [c] = await q<Record<string, number>>(
    `select
       (select count(distinct matric) from enrolment where session = $1)::int as pelajar,
       (select count(*) from spm_result sr where exists (select 1 from enrolment e where e.session = $1 and e.matric = sr.matric))::int as spm,
       (select count(*) from staff where active)::int as pensyarah,
       (select count(*) from teaching where session = $1 and term = 1)::int as mengajar1,
       (select count(*) from teaching where session = $1 and term = 2)::int as mengajar2,
       (select count(*) from result where session = $1 and exam = 'PSPM1')::int as pspm1,
       (select count(*) from result where session = $1 and exam = 'PSPM2')::int as pspm2,
       (select count(*) from benchmark where session = $1)::int as bmkpm,
       (select count(*) from glam_participant where session = $1)::int as glam,
       (select count(*) from tov_map)::int as rujukan`, [session]);
  const last = await q<{ dataset: string; at: string; by_user: string; file_name: string }>(
    `select distinct on (dataset) dataset, at, by_user, file_name from import_log
     where session = $1 or session is null order by dataset, at desc`, [session]);
  const lastBy = new Map(last.map((l) => [l.dataset, l]));
  const count: Record<string, string> = {
    pelajar: `${c.pelajar} pelajar`, spm: `${c.spm} gred SPM`, pensyarah: `${c.pensyarah} akaun`,
    mengajar: `Sem 1: ${c.mengajar1} · Sem 2: ${c.mengajar2}`, pspm1: `${c.pspm1} gred`, pspm2: `${c.pspm2} gred`,
    bmkpm: `${c.bmkpm} subjek`, glam: `${c.glam} penyertaan`, rujukan: `${c.rujukan} padanan TOV`,
  };
  const done: Record<string, boolean> = {
    pelajar: c.pelajar > 0, spm: c.spm > 0, pensyarah: c.pensyarah > 1, mengajar: c.mengajar1 > 0,
    pspm1: c.pspm1 > 0, pspm2: c.pspm2 > 0, bmkpm: c.bmkpm > 0, glam: c.glam > 0, rujukan: c.rujukan > 0,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Data</h1><Orbit />
          <p className="mt-1 text-sm text-muted">
            Pilih sesi, kemudian muat naik setiap dataset. Muat turun templat untuk format yang betul. Muat naik semula mengemas kini, tidak menduplikasi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex gap-2">
            <select name="s" defaultValue={session} className="input py-1.5">
              {sessions.map((s) => <option key={s.code} value={s.code}>{s.code}{s.is_current ? " (semasa)" : ""}</option>)}
            </select>
            <button className="btn-ghost">Pilih</button>
          </form>
          {session && !isDemo(session) && !sessions.find((s) => s.code === session)?.is_current && (
            <form action={makeCurrent}><input type="hidden" name="code" value={session} />
              <button className="btn-ghost">Jadikan sesi semasa</button></form>
          )}
          <form action={createSession} className="flex gap-2">
            <input name="code" placeholder="2027/2028" className="input w-28 py-1.5" />
            <button className="btn">+ Sesi baharu</button>
          </form>
        </div>
      </div>
      {sp.e === "fmt" && <p className="text-sm text-red-600">Format sesi mesti seperti 2027/2028.</p>}
      {isDemo(session) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <b>{session}</b> ialah data demo untuk rujukan, dan hanya admin yang nampak sesi ini. Muat naik tidak diterima untuk sesi demo, dan sesi demo tidak boleh dijadikan sesi semasa. Untuk data sebenar, pilih sesi sebenar (contoh 2026/2027).
        </p>
      )}

      <div>
      <RankTabs label="Pilih bahagian data" cols="wrap" printPrefix="" initial={DATASETS.some((d) => d.key === sp.t) || sp.t === "diagnostik" ? sp.t! : "status"}
        panels={[
          { id: "status", label: "Status dataset", content: (
            <div className="card overflow-x-auto p-0">
              <table className="tbl">
                <thead><tr><th>Dataset</th><th>Status ({session})</th><th>Kandungan</th><th>Muat naik terakhir</th></tr></thead>
                <tbody>
                  {DATASETS.map((d) => {
                    const l = lastBy.get(d.key);
                    return (
                      <tr key={d.key}>
                        <td className="font-medium">{d.title}{!d.perSession && <span className="ml-1 text-xs text-slate-400">(semua sesi)</span>}</td>
                        <td>{done[d.key] ? <span className="text-green-700">✓ Ada</span> : <span className="text-amber-600">Belum</span>}</td>
                        <td className="text-slate-600">{count[d.key]}</td>
                        <td className="text-xs text-muted">
                          {l ? `${new Date(l.at).toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur" })} · ${l.by_user} · ${l.file_name}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>) },
          ...DATASETS.flatMap((d): RankPanel[] => {
            const card: RankPanel = { id: d.key, label: `${TAB[d.key] ?? d.title}${done[d.key] ? " ✓" : ""}`, content: (
              <div className="max-w-2xl">
                <DatasetCard dataset={d.key} title={d.title} help={d.help} session={session}
                  perSession={d.perSession} hasTemplate={!!d.template}>
                  {d.key === "mengajar" && c.mengajar1 > 0 && (
                    <form action={copyTeaching} className="mt-2">
                      <input type="hidden" name="code" value={session} />
                      <button className="text-xs text-navy-700 underline">Salin senarai Sem 1 ke Sem 2 (jika pensyarah sama)</button>
                    </form>
                  )}
                </DatasetCard>
              </div>) };
            // Diagnostik sits after PSPM Sem II & IV, next to the other marks
            return d.key === "pspm2" ? [card, { id: "diagnostik", label: `Diagnostik${Object.keys(diagStatus).length ? " ✓" : ""}`, content: (
              <div className="space-y-8">
                <div className="max-w-2xl"><DiagCard session={session} scope={diagScope} status={diagStatus} /></div>
                {diagPanel({ s: session, t: "diagnostik" })}
              </div>) }] : [card];
          }),
        ]} />
      </div>
    </div>
  );
}
