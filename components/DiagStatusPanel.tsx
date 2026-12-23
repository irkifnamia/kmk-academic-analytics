import Link from "next/link";
import { qc as q } from "@/lib/db";
import type { User } from "@/lib/session";
import { Filters, MultiSelect } from "@/components/ui";
import { pick, picks, pickIf, single } from "@/lib/multi";
import { JURUSAN_ORDER, jur as jurName } from "@/lib/awards";
import { GradeStatus } from "@/components/GradeStatus";

const PROGS = ["SDS-1|2", "SES-1|2", "SES-3|4"];
const SHORT: Record<string, string> = { "SDS-1|2": "SDS", "SES-1|2": "SES 1|2", "SES-3|4": "SES 3|4" };
const TERM: Record<number, string> = { 1: "Sem I / III", 2: "Sem II / IV" };

export type DiagStatusSearch = { sem?: string; d?: string; prog?: string | string[]; p?: string | string[]; jur?: string | string[]; sub?: string | string[]; class?: string };

/**
 * "Semak status markah" on the Muat naik diagnostik page (and the Diagnostik tab of the admin Data page): the same
 * Status markah as Diagnostik → Status markah (components/GradeStatus.tsx, scope lib/statusScope.ts), with the same
 * semester and D1 / D2 / D3 pills and the same Program, Sistem, Jurusan and Subjek filters, and the same defaults
 * (Sem II / IV when it has classes, the latest test with marks). The semester goes in `sem`, since `t` is the Data page's tab.
 * `keep` holds the host page's own params (session, tab), carried on every link and in the filter form.
 */
export async function DiagStatusPanel({ user, session, sp, base, keep }: {
  user: User; session: string; sp: DiagStatusSearch; base: string; keep: Record<string, string>;
}) {
  const terms = (await q<{ term: number }>(`select term from teaching where session = $1 union select term from diagnostic where session = $1 order by 1`, [session])).map((r) => r.term);
  const t = terms.includes(Number(sp.sem)) ? Number(sp.sem) : terms.includes(2) ? 2 : (terms.at(-1) ?? 1);
  const alirans = await q<{ code: string; label: string; jurusan: string; programme: string }>(`select code, label, jurusan, programme from aliran`, []);
  const prog = pick(sp.prog, ["SDS", "SES"]);
  const sisOpts = PROGS.filter((x) => !prog || picks(prog).includes(x.split("-")[0]));
  const p = pick(sp.p, sisOpts);
  const jurOpts = JURUSAN_ORDER.filter((j) => alirans.some((a) => a.jurusan === j));
  const jur = pick(sp.jur, jurOpts);
  const alCodes = prog || p || jur ? (alirans.filter((a) => (!prog || picks(prog).includes(a.programme)) && (!p || picks(p).includes(a.label)) && (!jur || picks(jur).includes(a.jurusan)))
    .map((a) => a.code).join(",") || "-") : "";
  const subs = pickIf(picks(sp.sub).map((x) => x.toUpperCase()).join(","), (x) => /^[A-Z]{2}$/.test(x));
  const sub = single(subs);
  const cls = (sp.class ?? "").toUpperCase().slice(0, 12);
  const tests = (await q<{ test: number }>(`select distinct test from diagnostic where session = $1 and term = $2 order by 1`, [session, t])).map((r) => r.test);
  const dt = [1, 2, 3].includes(Number(sp.d)) ? Number(sp.d) : (tests.at(-1) ?? 1);
  const subjOpts = await q<{ subject: string }>(`select distinct subject from teaching where session = $1 and term = $2 order by 1`, [session, t]);
  const href = (x: Partial<Record<keyof DiagStatusSearch, string>>) => `${base}?${new URLSearchParams(Object.entries({ ...keep, sem: sp.sem ? String(t) : "", d: String(dt), prog, p, jur, sub: subs, class: cls, ...x })
    .filter(([, v]) => v) as [string, string][])}`;
  const pill = (on: boolean) => `whitespace-nowrap rounded-lg px-4 py-1.5 text-center font-medium ${on ? "bg-navy-900 text-white" : "text-muted hover:text-navy-900"}`;

  return (
    <section id="semak-status" className="scroll-mt-16">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-navy-900">Semak status markah</h2>
          <p className="mt-1 text-sm text-muted">Status kemasukan markah Diagnostik {dt} bagi {TERM[t]}, sesi {session}: kelas, subjek, pensyarah dan pelajar yang belum ada markah. Sama seperti Diagnostik → Status markah.</p>
        </div>
        <Filters action={`${base}#semak-status`}>
          {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {sp.sem && <input type="hidden" name="sem" value={t} />}
          <input type="hidden" name="d" value={dt} />
          <MultiSelect name="prog" value={prog} all="Semua program" label="Program" options={["SDS", "SES"].map((x) => ({ value: x, label: x }))} />
          <MultiSelect name="p" value={p} all="Semua sistem" label="Sistem" options={sisOpts.map((x) => ({ value: x, label: SHORT[x] }))} />
          <MultiSelect name="jur" value={jur} all="Semua jurusan" label="Jurusan" options={jurOpts.map((x) => ({ value: x, label: jurName(x) }))} />
          <MultiSelect name="sub" value={subs} all="Semua subjek" label="Subjek" options={subjOpts.map((s) => ({ value: s.subject, label: s.subject }))} />
        </Filters>
      </div>
      <p className="mb-3 text-xs text-muted">Nota: D3 = Ultimate Spark.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 text-sm">
          {[1, 2].map((x) => terms.includes(x) ? (
            <Link key={x} href={href({ sem: String(x), class: "", d: "" }) + "#semak-status"} scroll={false} className={pill(x === t)}>{TERM[x]}</Link>
          ) : <span key={x} className="rounded-lg px-4 py-1.5 text-center font-medium text-muted/40">{TERM[x]}</span>)}
        </div>
        <div className="grid grid-cols-3 rounded-xl border border-line bg-white p-1 text-sm">
          {[1, 2, 3].map((x) => <Link key={x} href={href({ d: String(x), class: "" }) + "#semak-status"} scroll={false} className={pill(x === dt)}>D{x}</Link>)}
        </div>
      </div>
      <GradeStatus kind="diag" user={user} session={session} term={t} test={dt} alCodes={alCodes} subs={subs} cls={cls} sub={sub ?? ""}
        href={(x) => href(x as Partial<Record<keyof DiagStatusSearch, string>>)} />
    </section>
  );
}
