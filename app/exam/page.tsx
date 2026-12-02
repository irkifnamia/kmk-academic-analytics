import Link from "next/link";
import { requireUser, currentSession, staffScope } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

const GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];
const BANDS = ["A*", "A", "B", "C", "D"];
const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const f2 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const f1 = (v: unknown) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
const sign = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}`);

type Search = { session?: string; t?: string; prog?: string; sub?: string };

function GradeBar({ counts, total }: { counts: Record<string, number>; total: number }) {
  return (
    <div className="flex h-4 w-48 overflow-hidden rounded bg-slate-100" title={GRADES.filter((g) => counts[g]).map((g) => `${g}: ${counts[g]}`).join(" · ")}>
      {GRADES.map((g, i) => {
        const n = counts[g] ?? 0;
        if (!n) return null;
        return <div key={g} style={{ width: `${(100 * n) / total}%`, opacity: Math.max(0.15, 1 - i * 0.12) }} className="bg-brand" />;
      })}
    </div>
  );
}

export default async function ExamPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const session = sp.session ?? (await currentSession()) ?? "";
  const term = sp.t === "1" ? 1 : 2;
  const prog = PROGS.includes(sp.prog ?? "") ? sp.prog! : "";
  const sessions = (await q<{ code: string }>(`select code from academic_session order by code desc`)).map((r) => r.code);
  const hasT2 = (await q<{ n: number }>(`select count(*)::int n from result where session = $1 and exam = 'PSPM2'`, [session]))[0].n > 0;
  const where = `session = $1 and term = $2 and ($3 = '' or aliran_label = $3)`;
  const base = [session, hasT2 ? term : 1, prog];
  const t = base[1] as number;

  const [k] = await q<Record<string, string>>(
    `select count(*) n, count(distinct matric) students, avg(ng) ng,
            100.0 * avg((grade = 'A')::int) pct_a, 100.0 * avg((ng >= 3.67)::int) pct_am,
            100.0 * avg((ng >= 2)::int) pct_pass, avg(score) score,
            100.0 * avg((ng >= etr_ng)::int) filter (where etr_ng is not null) pct_etr
     from v_result where ${where}`, base);

  const subjects = await q<{
    aliran_label: string; subject: string; unit: string; n: number; ng: string; score: string | null;
    pct_a: string; pct_etr: string | null; grades: Record<string, number>; bands: Record<string, number>; bmkpm: string | null;
  }>(
    `select v.aliran_label, v.subject, v.unit, count(*)::int n, avg(v.ng) ng, avg(v.score) score,
            100.0 * avg((v.grade = 'A')::int) pct_a,
            100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
            (select jsonb_object_agg(grade, c) from (select grade, count(*) c from v_result x
               where x.session = v.session and x.term = v.term and x.aliran_label = v.aliran_label and x.subject = v.subject group by grade) g) grades,
            (select jsonb_object_agg(band, c) from (select band, count(*) c from v_result x
               where x.session = v.session and x.term = v.term and x.aliran_label = v.aliran_label and x.subject = v.subject and band is not null group by band) b) bands,
            max(bm.ng_bmkpm) bmkpm
     from v_result v
     left join benchmark bm on bm.session = v.session and bm.term = v.term and bm.aliran_label = v.aliran_label and bm.subject = v.subject
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3)
     group by v.session, v.term, v.aliran_label, v.subject, v.unit
     order by v.aliran_label, v.unit, v.subject`, base);

  const subjectList = [...new Set(subjects.map((s) => s.subject))].sort();
  const sub = subjectList.includes(sp.sub ?? "") ? sp.sub! : subjectList[0] ?? "";

  // Lecturer names visible to this user; everyone else is anonymised
  const scope = staffScope(user, "st", 5);
  const classes = await q<{
    class: string; aliran_label: string; n: number; ng: string; pct_a: string; score: string | null; pct_etr: string | null;
    lecturers: { id: number; name: string; code: string; visible: boolean }[] | null;
  }>(
    `select v.class, v.aliran_label, count(*)::int n, avg(v.ng) ng, 100.0 * avg((v.grade = 'A')::int) pct_a,
            avg(v.score) score, 100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
            (select jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name, 'code', st.code, 'visible', ${scope.sql}))
               from teaching tc join staff st on st.id = tc.staff_id
               where tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject) lecturers
     from v_result v
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3) and v.subject = $4
     group by v.session, v.term, v.class, v.aliran_label, v.subject
     order by avg(v.score) desc nulls last, v.class`, [...base, sub, ...scope.params]);

  const lecturers = await q<{
    staff_id: number; name: string; code: string; visible: boolean; classes: number; n: number;
    ng: string; score: string | null; pct_etr: string | null; pct_a: string;
  }>(
    `select st.id staff_id, st.name, st.code, ${scope.sql} visible,
            count(distinct v.class)::int classes, count(*)::int n, avg(v.ng) ng, avg(v.score) score,
            100.0 * avg((v.ng >= v.etr_ng)::int) filter (where v.etr_ng is not null) pct_etr,
            100.0 * avg((v.grade = 'A')::int) pct_a
     from v_result v
     join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
     join staff st on st.id = tc.staff_id
     where v.session = $1 and v.term = $2 and ($3 = '' or v.aliran_label = $3) and v.subject = $4
     group by st.id
     order by avg(v.score) desc nulls last`, [...base, sub, ...scope.params]);

  const matrix = await q<{ tov: string; grade: string; n: number }>(
    `select coalesce(tov_grade, '—') tov, grade, count(*)::int n from v_result
     where session = $1 and term = $2 and ($3 = '' or aliran_label = $3) and subject = $4 group by 1, 2`, [...base, sub]);
  const tovRows = GRADES.filter((g) => matrix.some((m) => m.tov === g)).concat(matrix.some((m) => m.tov === "—") ? ["—"] : []);
  const gradeCols = GRADES.filter((g) => matrix.some((m) => m.grade === g));
  const cell = (tov: string, g: string) => matrix.find((m) => m.tov === tov && m.grade === g)?.n ?? 0;
  const etrOf = (tov: string) => (tov === "—" ? -1 : Math.max(0, GRADES.indexOf(tov) - 1));

  // Anonymised labels: stable letters by rank among the hidden ones
  let hiddenIdx = 0;
  const label = (l: { visible: boolean; name: string; code: string }) =>
    l.visible ? `${l.code} · ${l.name}` : `Pensyarah ${++hiddenIdx}`;
  const lecLabels = new Map(lecturers.map((l) => [l.staff_id, label(l)]));

  const link = (p: Partial<Search>) => {
    const u = new URLSearchParams({ session, t: String(t), prog, sub, ...p } as Record<string, string>);
    return `/exam?${u}`;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Analisis peperiksaan</h1>
          <p className="mt-1 text-sm text-slate-500">
            Prestasi PSPM mengikut subjek, kelas dan pensyarah, berbanding TOV (gred SPM) dan purata nasional BMKPM.
          </p>
        </div>
        <form className="flex flex-wrap gap-2">
          <select name="session" defaultValue={session} className="input w-auto py-1.5">
            {sessions.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select name="t" defaultValue={String(t)} className="input w-auto py-1.5">
            <option value="1">PSPM Sem I / III</option>
            {hasT2 && <option value="2">PSPM Sem II / IV</option>}
          </select>
          <select name="prog" defaultValue={prog} className="input w-auto py-1.5">
            <option value="">Semua program</option>
            {PROGS.map((p) => <option key={p}>{p}</option>)}
          </select>
          <input type="hidden" name="sub" value={sub} />
          <button className="btn-ghost">Tapis</button>
        </form>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Purata NG", f2(k.ng), `${k.n} gred · ${k.students} pelajar`],
          ["% gred A", f1(k.pct_a), "A sahaja"],
          ["% A dan A-", f1(k.pct_am), "NG ≥ 3.67"],
          ["% lulus", f1(k.pct_pass), "gred C dan ke atas"],
          ["Capai ETR", f1(k.pct_etr), "% gred ≥ TOV + 1 gred"],
          ["Skor vs TOV", sign(k.score === null ? null : Number(k.score)), "purata NG − NG TOV"],
        ].map(([l, v, s]) => (
          <div key={l} className="card">
            <p className="text-xs uppercase tracking-wide text-slate-500">{l}</p>
            <p className="mt-1 text-2xl font-semibold text-brand">{v}</p>
            <p className="text-xs text-slate-400">{s}</p>
          </div>
        ))}
      </div>

      <div className="card overflow-x-auto">
        <h2 className="font-semibold">Prestasi subjek</h2>
        <p className="text-xs text-slate-500">Klik subjek untuk melihat kelas, pensyarah dan perpindahan TOV → PSPM.</p>
        <table className="tbl mt-3">
          <thead>
            <tr>
              <th>Program</th><th>Subjek</th><th className="text-right">Calon</th><th>Taburan gred</th>
              <th className="text-right">NG KMK</th><th className="text-right">BMKPM</th><th className="text-right">Beza</th>
              <th className="text-right">% A</th><th className="text-right">Capai ETR</th><th className="text-right">Skor vs TOV</th>
              <th>Band A*/A/B/C/D</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => {
              const diff = s.bmkpm === null ? null : Number(s.ng) - Number(s.bmkpm);
              const nb = Object.values(s.bands ?? {}).reduce((a, b) => a + b, 0);
              return (
                <tr key={s.aliran_label + s.subject} className={s.subject === sub ? "bg-brand-soft/60" : ""}>
                  <td className="text-slate-500">{s.aliran_label}</td>
                  <td><Link href={link({ sub: s.subject })} className="font-medium text-brand underline-offset-2 hover:underline">{s.subject}</Link>
                    <span className="ml-1 text-xs text-slate-400">{s.unit}</span></td>
                  <td className="text-right">{s.n}</td>
                  <td><GradeBar counts={s.grades ?? {}} total={s.n} /></td>
                  <td className="text-right font-medium">{f2(s.ng)}</td>
                  <td className="text-right text-slate-500">{f2(s.bmkpm)}</td>
                  <td className={`text-right ${diff === null ? "" : diff >= 0 ? "text-green-700" : "text-red-600"}`}>{sign(diff)}</td>
                  <td className="text-right">{f1(s.pct_a)}</td>
                  <td className="text-right">{f1(s.pct_etr)}</td>
                  <td className="text-right">{sign(s.score === null ? null : Number(s.score))}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">
                    {BANDS.map((b) => `${Math.round((100 * (s.bands?.[b] ?? 0)) / (nb || 1))}`).join(" / ")}%
                  </td>
                </tr>
              );
            })}
            {!subjects.length && <tr><td colSpan={11} className="text-slate-400">Tiada keputusan untuk pilihan ini.</td></tr>}
          </tbody>
        </table>
      </div>

      {sub && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Subjek {sub}</h2>
            <div className="flex flex-wrap gap-1">
              {subjectList.map((s) => (
                <Link key={s} href={link({ sub: s })}
                  className={`rounded-md px-2 py-0.5 text-xs ${s === sub ? "bg-brand text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{s}</Link>
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card overflow-x-auto">
              <h3 className="font-semibold">Pensyarah</h3>
              <p className="text-xs text-slate-500">
                Disusun ikut skor vs TOV (nilai tambah). {user.role === "admin" || user.role === "management"
                  ? "Semua nama dipaparkan." : "Nama di luar skop anda dipaparkan tanpa nama."}
              </p>
              <table className="tbl mt-3">
                <thead><tr><th>#</th><th>Pensyarah</th><th className="text-right">Kelas</th><th className="text-right">Calon</th>
                  <th className="text-right">NG</th><th className="text-right">Capai ETR</th><th className="text-right">Skor</th></tr></thead>
                <tbody>
                  {lecturers.map((l, i) => (
                    <tr key={l.staff_id} className={l.staff_id === user.id ? "bg-amber-50" : ""}>
                      <td className="text-slate-400">{i + 1}</td>
                      <td className={l.visible ? "" : "text-slate-400"}>{lecLabels.get(l.staff_id)}</td>
                      <td className="text-right">{l.classes}</td>
                      <td className="text-right">{l.n}</td>
                      <td className="text-right">{f2(l.ng)}</td>
                      <td className="text-right">{f1(l.pct_etr)}</td>
                      <td className="text-right font-medium">{sign(l.score === null ? null : Number(l.score))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card overflow-x-auto">
              <h3 className="font-semibold">TOV → PSPM</h3>
              <p className="text-xs text-slate-500">Bilangan calon. Sel berlorek = capai ETR (sekurang-kurangnya satu gred di atas TOV).</p>
              <table className="tbl mt-3 text-center">
                <thead><tr><th>TOV \ PSPM</th>{gradeCols.map((g) => <th key={g} className="text-center">{g}</th>)}<th className="text-center">Jumlah</th></tr></thead>
                <tbody>
                  {tovRows.map((tv) => {
                    const tot = gradeCols.reduce((a, g) => a + cell(tv, g), 0);
                    return (
                      <tr key={tv}>
                        <td className="font-medium">{tv}</td>
                        {gradeCols.map((g) => {
                          const n = cell(tv, g);
                          const hit = etrOf(tv) >= 0 && GRADES.indexOf(g) <= etrOf(tv);
                          return <td key={g} className={`${hit && n ? "bg-green-50 text-green-800" : ""} ${n ? "" : "text-slate-300"}`}>{n || "·"}</td>;
                        })}
                        <td className="text-slate-500">{tot}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <h3 className="font-semibold">Kelas</h3>
            <table className="tbl mt-3">
              <thead><tr><th>Kelas</th><th>Program</th><th>Pensyarah</th><th className="text-right">Calon</th><th className="text-right">NG</th>
                <th className="text-right">% A</th><th className="text-right">Capai ETR</th><th className="text-right">Skor vs TOV</th></tr></thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.class + c.aliran_label}>
                    <td className="font-medium">{c.class}</td>
                    <td className="text-slate-500">{c.aliran_label}</td>
                    <td className="text-xs">{(c.lecturers ?? []).map((l) => lecLabels.get(l.id) ?? (l.visible ? l.code : "—")).join(", ")}</td>
                    <td className="text-right">{c.n}</td>
                    <td className="text-right">{f2(c.ng)}</td>
                    <td className="text-right">{f1(c.pct_a)}</td>
                    <td className="text-right">{f1(c.pct_etr)}</td>
                    <td className="text-right font-medium">{sign(c.score === null ? null : Number(c.score))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-xs text-slate-400">
        NG = nilai gred (A = 4.00). TOV = gred SPM subjek berkaitan ditukar ke skala PSPM. ETR = satu gred di atas TOV.
        Skor vs TOV = NG PSPM − NG TOV; band A* ≥ 0.67, A ≥ 0.33, B ≥ 0, C ≥ −0.33, D di bawahnya.
      </p>
    </div>
  );
}
