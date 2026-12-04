import Link from "next/link";
import { DiagSummary } from "@/components/DiagSummary";
import { requireUser, currentSession } from "@/lib/session";
import { q } from "@/lib/db";
import { PageHeader, Stat, Card, Empty, Filters, fmt } from "@/components/ui";
import { CompareBars, BandSpread, GroupedBars } from "@/components/charts";
import { PROG_COLOR } from "@/components/palette";
import { LECTURER_RESULTS_CTE } from "@/lib/lecturers";
import { sessionMeta } from "@/lib/meta";
import { CountUp, Ring } from "@/components/motion";

export const dynamic = "force-dynamic";
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };

export default async function Home({ searchParams }: { searchParams: Promise<{ session?: string; t?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const { sessions, hasT2 } = await sessionMeta(session);

  if (!session) {
    return (
      <>
        <PageHeader title={`Selamat datang, ${user.name.split(" ")[0]}`} />
        <Empty>
          Belum ada data.{" "}
          {user.role === "admin" ? <Link className="font-semibold text-navy-700 underline" href="/admin/data">Muat naik data sekarang</Link> : "Admin akan memuat naik data tidak lama lagi."}
        </Empty>
      </>
    );
  }

  const term = hasT2 && sp.t !== "1" ? 2 : 1;

  const kP = q<Record<string, string>>(
    `select (select count(distinct matric) from enrolment where session = $1) students,
            (select count(distinct e.matric) from enrolment e join aliran a on a.code = e.aliran where e.session = $1 and a.programme = 'SDS') sds,
            (select count(distinct e.matric) from enrolment e join aliran a on a.code = e.aliran where e.session = $1 and a.programme = 'SES') ses,
            (select count(distinct staff_id) from teaching where session = $1) lecturers,
            (select avg(pngs) from student_term where session = $1 and term = $2) pngs,
            (select 100.0 * avg((pngs >= 4)::int) from student_term where session = $1 and term = $2) pct4,
            (select 100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) from v_result where session = $1 and term = $2) etr,
            (select avg(score) from v_result where session = $1 and term = $2) score`, [session, term]);

  const subjectsP = q<{ subject: string; aliran_label: string; kmk: string; bmkpm: string | null }>(
    `select v.subject, v.aliran_label, avg(v.ng) kmk, max(b.ng_bmkpm) bmkpm from v_result v
     left join benchmark b on b.session = v.session and b.term = v.term and b.aliran_label = v.aliran_label and b.subject = v.subject
     where v.session = $1 and v.term = $2 group by v.subject, v.aliran_label order by v.aliran_label, v.subject`, [session, term]);

  const bandsP = q<{ term: number; band: string; n: number }>(
    `select term, band, count(*)::int n from v_result where session = $1 and band is not null group by 1, 2`, [session]);

  const progsP = q<{ label: string; t1: string | null; t2: string | null }>(
    `select a.label, avg(st.pngs) filter (where st.term = 1) t1, avg(st.pngs) filter (where st.term = 2) t2
     from student_term st join enrolment e on e.session = st.session and e.term = st.term and e.matric = st.matric
     join aliran a on a.code = e.aliran where st.session = $1 group by a.label order by a.label`, [session]);

  // A lecturer sees their own snapshot first
  const mineP = user.role === "lecturer"
    ? (q<{ n: number; classes: number; beza: string; etr: string; score: string }>(
        `with ${LECTURER_RESULTS_CTE}
         select count(*)::int n, count(distinct class)::int classes, avg(beza) beza, avg(score) score,
                100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) etr
         from lr where staff_id = $3`, [session, term, user.id]))
    : Promise.resolve([]);

  const [[k], subjects, bands, progs, [mine]] = await Promise.all([kP, subjectsP, bandsP, progsP, mineP]);
  const termLabel = term === 1 ? "PSPM Sem I / III" : "PSPM Sem II / IV";
  const worst = [...subjects].filter((s) => s.bmkpm !== null).sort((a, b) => (Number(a.kmk) - Number(a.bmkpm)) - (Number(b.kmk) - Number(b.bmkpm)))[0];

  return (
    <>
      <PageHeader title={`Selamat datang, ${user.name.split(" ")[0]}`} sub={`Ringkasan sesi ${session} · ${termLabel}`}>
        <Filters>
          {sessions.length > 1 && <select name="session" defaultValue={session} className="input">{sessions.map((s) => <option key={s}>{s}</option>)}</select>}
          <select name="t" defaultValue={String(term)} className="input">
            <option value="1">PSPM Sem I / III</option>{hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
        </Filters>
      </PageHeader>

      {mine && mine.n > 0 && (
        <Link href="/lecturers" className="mb-6 flex items-center justify-between rounded-2xl bg-navy-900 px-5 py-4 text-white hover:bg-navy-800">
          <span className="font-semibold text-kgold">Lihat profil saya</span>
          <span aria-hidden className="text-xl leading-none text-kgold">›</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat className="lift rise" style={{ ["--i" as string]: 0 }} label="Pelajar" value={<CountUp value={k.students} />} sub={`SDS ${k.sds} · SES ${k.ses}`} />
        <Stat className="lift rise" style={{ ["--i" as string]: 1 }} label="Pensyarah" value={<CountUp value={k.lecturers} />} sub="mengajar sesi ini" />
        <Stat className="lift rise" style={{ ["--i" as string]: 2 }} label="Min PNGS" value={<CountUp value={fmt.n2(k.pngs)} />} sub={`${fmt.n1(k.pct4)}% dapat 4.00`} />
        <Stat className="lift rise" style={{ ["--i" as string]: 3 }} label="Capai sasaran"
          value={<span className="flex items-center justify-between gap-2"><CountUp value={`${fmt.n1(k.etr)}%`} /><Ring pct={Number(k.etr)} size={38} /></span>} sub="gred ≥ TOV + 1 gred" />
        <Stat className="lift rise col-span-2 lg:col-span-1" style={{ ["--i" as string]: 4 }} label="Lonjakan min" value={<CountUp value={fmt.sign(k.score)} />} sub="NG PSPM − NG TOV" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card className="lift rise" style={{ ["--i" as string]: 5 }} title="NG KMK berbanding min nasional" hint={worst ? `Jurang terbesar: ${worst.subject} (${SHORT[worst.aliran_label]}) ${fmt.sign(Number(worst.kmk) - Number(worst.bmkpm))}` : undefined}>
          <CompareBars animate rows={subjects.map((s) => ({ label: `${s.subject} ${SHORT[s.aliran_label]}`, kmk: Number(s.kmk), bmkpm: s.bmkpm === null ? null : Number(s.bmkpm) }))} />
        </Card>
        <div className="grid gap-6">
          <Card className="lift rise" style={{ ["--i" as string]: 6 }} title="Band pencapaian" hint="NG PSPM − NG TOV bagi setiap gred subjek">
            <BandSpread animate rows={[1, 2].filter((t) => bands.some((b) => b.term === t)).map((t) => ({
              label: t === 1 ? "Sem I / III" : "Sem II / IV",
              counts: Object.fromEntries(bands.filter((b) => b.term === t).map((b) => [b.band, b.n])),
            }))} />
          </Card>
          <Card className="lift rise" style={{ ["--i" as string]: 7 }} title="Min PNGS mengikut program">
            <GroupedBars animate domain={[3, 4]} rows={progs.map((p) => ({ label: SHORT[p.label] ?? p.label, t1: p.t1 === null ? null : Number(p.t1), t2: p.t2 === null ? null : Number(p.t2) }))}
              series={[{ key: "t1", label: "Sem I / III", color: PROG_COLOR["SDS-1|2"] }, { key: "t2", label: "Sem II / IV", color: PROG_COLOR["SES-1|2"] }]} />
          </Card>
        </div>
      </div>

      <div className="rise" style={{ ["--i" as string]: 8 }}><DiagSummary session={session} term={term} className="mt-6" /></div>
    </>
  );
}
