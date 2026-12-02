import Link from "next/link";
import { notFound } from "next/navigation";
import { q } from "@/lib/db";
import { requireUser, staffScope, currentSession } from "@/lib/session";
import { sessionMeta } from "@/lib/meta";
import { PrintButton } from "@/components/charts";
import { Empty, Restricted } from "@/components/ui";
import { STAFF_SCOPE_TEXT } from "@/lib/scopeText";
import { OfficialSlip, buildSlips, type SlipRow, type Band, type Scale } from "@/components/PdpSlip";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  return { title: `Slip PdP ${decodeURIComponent((await params).code).toUpperCase()}` };
}

/** Official KMK "Slip Pencapaian PdP Pensyarah", one page per subject, ready to print. */
export default async function LecturerSlip({
  params, searchParams,
}: { params: Promise<{ code: string }>; searchParams: Promise<{ session?: string; t?: string; kind?: string; sys?: string }> }) {
  const user = await requireUser();
  const code = decodeURIComponent((await params).code).toUpperCase();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { hasT2 } = await sessionMeta(session);
  const term = hasT2 && sp.t !== "1" ? 2 : 1;
  const kind = sp.kind === "perancangan" ? "perancangan" : "pencapaian";
  const sys = sp.sys === "SDS" || sp.sys === "SES" ? sp.sys : "";

  const scope = staffScope(user, "st", 2);
  const [me] = await q<{ id: number; code: string; name: string }>(
    `select st.id, st.code, st.name from staff st where st.code = $1 and ${scope.sql}`, [code, ...scope.params]);
  if (!me) {
    const [exists] = await q<{ name: string }>(`select name from staff where code = $1 and active`, [code]);
    if (!exists) notFound();
    return (
      <Restricted title="Profil pensyarah tidak dapat dipaparkan" back={{ href: user.role === "lecturer" ? `/lecturers/${user.code}` : "/lecturers", label: user.role === "lecturer" ? "Lihat profil saya" : "Kembali ke Pensyarah" }}>
        {STAFF_SCOPE_TEXT[user.role]}
      </Restricted>
    );
  }

  const [rows, bands, scale] = await Promise.all([
    kind === "pencapaian"
      ? q<SlipRow>(`select subject, paper, unit, class, aliran_label, tov_grade, etr_grade, grade, tov_ng, etr_ng, ng
                  from v_lecturer where session = $1 and term = $2 and staff_id = $3 order by subject, class`, [session, term, me.id])
      // Planning slip: from class lists and SPM grades, so it works before any PSPM result exists
      : q<SlipRow>(`select tc.subject, (select min(p.code) from paper p where p.subject = tc.subject and p.term = tc.term) paper, sub.unit,
                         e.class, a.label aliran_label, tv.grade tov_grade, ge.grade etr_grade, null::text grade,
                         gt.ng tov_ng, ge.ng etr_ng, null::numeric ng
                  from teaching tc
                  join enrolment e on e.session = tc.session and e.term = tc.term and e.class = tc.class
                  join aliran a on a.code = e.aliran
                  join subject sub on sub.code = tc.subject and sub.counted
                  left join v_tov tv on tv.matric = e.matric and tv.subject = tc.subject
                  left join grade_scale gt on gt.grade = tv.grade
                  left join grade_scale ge on ge.point = least(gt.point + 1, 10)
                  where tc.session = $1 and tc.term = $2 and tc.staff_id = $3 order by tc.subject, e.class`, [session, term, me.id]),
    q<Band>(`select min_score::float8 min_score, code, label from achievement_band`),
    q<Scale>(`select grade, ng::float8 ng from grade_scale`),
  ]);
  const slips = buildSlips(rows.filter((r) => !sys || (sys === "SDS") === r.aliran_label.startsWith("SDS")), bands, scale, term);
  const back = `/lecturers/${me.code}?session=${encodeURIComponent(session)}&t=${term}${sys ? `&sys=${sys}` : ""}`;

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={back} className="text-sm font-medium text-navy-700 hover:underline">← Profil {me.name}</Link>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line bg-white p-0.5 text-sm">
            {[1, ...(hasT2 ? [2] : [])].map((t) => (
              <Link key={t} href={`/lecturers/${me.code}/slip?session=${encodeURIComponent(session)}&t=${t}&kind=${kind}${sys ? `&sys=${sys}` : ""}`}
                className={`rounded-full px-3 py-1 ${t === term ? "bg-navy-900 text-white" : "text-muted"}`}>Semester {t === 1 ? "1 / 3" : "2 / 4"}</Link>
            ))}
          </div>
          <PrintButton label={`Download slip ${kind}`} />
        </div>
      </div>
      {!slips.length ? <Empty>{kind === "perancangan" ? "Tiada kelas diajar oleh pensyarah ini untuk semester ini." : "Tiada keputusan PSPM bagi kelas pensyarah ini untuk semester ini."}</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white print:overflow-visible print:rounded-none print:border-0">
          <div className="min-w-[680px] print:min-w-0">
            {slips.map((d) => <OfficialSlip key={d.subject} d={d} name={me.name} session={session} kind={kind} />)}
          </div>
        </div>
      )}
    </>
  );
}
