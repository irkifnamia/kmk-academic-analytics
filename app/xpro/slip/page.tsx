import Link from "next/link";
import { q } from "@/lib/db";
import { requireUser, currentSession, canBoard, boardUnits } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { slipRows } from "@/lib/slips";
import { PrintButton } from "@/components/charts";
import { Empty, Restricted } from "@/components/ui";
import { OfficialSlip, buildSlips, type Band, type Scale } from "@/components/PdpSlip";

export const dynamic = "force-dynamic";
export const metadata = { title: "Slip pensyarah · XPRO" };

type Search = { session?: string; t?: string; kind?: string; sys?: string; sub?: string; code?: string };

/** JK XPRO: official PdP slips (pencapaian or perancangan) for every lecturer of the subjects in their scope, one per page. */
export default async function XproSlips({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canBoard(user, "xpro")) return <Restricted title="XPRO" back={{ href: "/", label: "Ringkasan" }}>Halaman ini untuk JK XPRO dan ketua.</Restricted>;
  const units = await boardUnits(user, "xpro");

  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2, teachT2 } = await sessionMeta(session);
  const kind = sp.kind === "perancangan" ? "perancangan" : "pencapaian";
  // Slip perancangan needs only the class list and TOV, so Sem II / IV opens once its class list is in
  const allow2 = hasT2 || (kind === "perancangan" && teachT2);
  const term = allow2 && (sp.t === "2" || (sp.t !== "1" && hasT2)) ? 2 : 1;
  const sys = sp.sys === "SDS" || sp.sys === "SES" ? sp.sys : "";

  const [rowsAll, staff, bands, scale] = await Promise.all([
    slipRows(kind, session, term, null, units),
    q<{ id: number; code: string; name: string }>(`select id, code, name from staff`),
    q<Band>(`select min_score::float8 min_score, code, label from achievement_band`),
    q<Scale>(`select grade, ng::float8 ng from grade_scale`),
  ]);
  const byId = new Map(staff.map((s) => [s.id, s]));
  const subjects = [...new Set(rowsAll.map((r) => r.subject))].sort();
  const sub = subjects.includes(sp.sub ?? "") ? sp.sub! : "";
  const rows = rowsAll.filter((r) => (!sys || (sys === "SDS") === r.aliran_label.startsWith("SDS")) && (!sub || r.subject === sub));
  const lecturers = [...new Set(rows.map((r) => r.staff_id))].map((id) => byId.get(id)!).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const code = lecturers.some((l) => l.code === sp.code) ? sp.code! : "";
  const shown = lecturers.filter((l) => !code || l.code === code);
  const slips = shown.flatMap((l) => buildSlips(rows.filter((r) => r.staff_id === l.id), bands, scale, term).map((d) => ({ l, d })));

  const link = (p: Partial<Search>) => `/xpro/slip?${new URLSearchParams(Object.fromEntries(Object.entries({ session, t: String(term), kind, sys, sub, code, ...p }).filter(([, v]) => v)) as Record<string, string>)}`;
  const seg = "rounded-lg px-3 py-1.5 text-center text-sm font-medium";

  return (
    <>
      <div className="no-print mb-4 space-y-3">
        <Link href={`/xpro?session=${encodeURIComponent(session)}&t=${term}`} className="text-sm font-medium text-navy-700 hover:underline">← XPRO</Link>
        <h1 className="text-2xl font-bold text-navy-900">Slip {kind} pensyarah</h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1">
            {(["pencapaian", "perancangan"] as const).map((k) => <Link key={k} href={link({ kind: k })} className={`${seg} ${k === kind ? "bg-navy-900 text-white" : "text-muted"}`}>Slip {k}</Link>)}
          </div>
          <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1">
            {[1, ...(allow2 ? [2] : [])].map((t) => <Link key={t} href={link({ t: String(t) })} className={`${seg} ${t === term ? "bg-navy-900 text-white" : "text-muted"}`}>Semester {t === 1 ? "1 / 3" : "2 / 4"}</Link>)}
          </div>
          <div className="grid grid-cols-3 rounded-xl border border-line bg-white p-1">
            {([["SDS", "SDS"], ["SES", "SES"], ["", "Keseluruhan"]] as const).map(([k, label]) => <Link key={label} href={link({ sys: k })} className={`${seg} ${k === sys ? "bg-navy-900 text-white" : "text-muted"}`}>{label}</Link>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {subjects.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {["", ...subjects].map((s) => <Link key={s || "all"} href={link({ sub: s, code: "" })} className={`rounded-full border px-3 py-1 text-xs font-medium ${s === sub ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-800"}`}>{s || "Semua subjek"}</Link>)}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-3">
          <p className="text-sm"><b className="text-navy-900">{slips.length}</b> slip untuk <b className="text-navy-900">{shown.length}</b> pensyarah{code ? "" : ", satu muka surat setiap slip"}.</p>
          <PrintButton label={code ? `Download slip ${kind}` : `Download semua slip ${kind}`} />
        </div>
        {lecturers.length > 1 && (
          <details className="rounded-xl border border-line bg-white p-3 text-sm">
            <summary className="cursor-pointer font-medium text-navy-900">Pilih seorang pensyarah {code && `(${code})`}</summary>
            <div className="mt-2 flex flex-wrap gap-1">
              <Link href={link({ code: "" })} className={`rounded-full border px-2.5 py-1 text-xs ${!code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>Semua</Link>
              {lecturers.map((l) => <Link key={l.code} href={link({ code: l.code })} title={l.name} className={`rounded-full border px-2.5 py-1 text-xs ${l.code === code ? "border-navy-900 bg-navy-900 text-white" : "border-line"}`}>{l.code}</Link>)}
            </div>
          </details>
        )}
      </div>

      {!slips.length ? <Empty>{kind === "perancangan" ? "Tiada kelas untuk pilihan ini." : "Tiada keputusan PSPM untuk pilihan ini."}</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white print:overflow-visible print:rounded-none print:border-0">
          <div className="min-w-[680px] print:min-w-0">
            {slips.map(({ l, d }) => <OfficialSlip key={`${l.code}-${d.subject}`} d={d} name={l.name} session={session} kind={kind} />)}
          </div>
        </div>
      )}
    </>
  );
}
