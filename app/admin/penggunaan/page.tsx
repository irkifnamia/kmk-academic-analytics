import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";
import { PageHeader, Filters, MultiSelect, Stat, Card, Empty } from "@/components/ui";
import { pick, picks } from "@/lib/multi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Penggunaan" };

const TZ = "Asia/Kuala_Lumpur";
const PERIODS = [["1", "Hari ini"], ["7", "7 hari"], ["30", "30 hari"], ["90", "90 hari"], ["365", "12 bulan"]] as const;
const DAYS = ["Isn", "Sel", "Rab", "Kha", "Jum", "Sab", "Ahd"];
const title = (u: string) => u.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const when = (d: Date | string | null) => d === null ? "—" : new Date(d).toLocaleString("ms-MY", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const KIND: Record<string, string> = { login: "Log masuk", view: "Paparan", download: "Muat turun", upload: "Muat naik" };

const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const isYmd = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
const addDays = (v: string, n: number) => { const d = new Date(`${v}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = (v: string) => new Date(`${v}T00:00:00Z`).toLocaleDateString("ms-MY", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const rangeTxt = (a: string, b: string) => (a === b ? dmy(a) : `${dmy(a)} – ${dmy(b)}`);

const PK: Record<string, string> = { semua: "Semua jenis", view: "Paparan halaman sahaja", login: "Log masuk sahaja", download: "Muat turun sahaja", upload: "Muat naik sahaja" };
const PK_SQL = `($3 = 'semua' or kind = $3)`;
const RANGE_SQL = `at >= ($1::date)::timestamp at time zone '${TZ}' and at < ($2::date + 1)::timestamp at time zone '${TZ}'`;

/** Delete usage records between two dates (both included). Only reached from the confirm button. */
async function purge(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const a = String(formData.get("pd")), b = String(formData.get("ph")), k = String(formData.get("pk"));
  if (!isYmd(a) || !isYmd(b) || !(k in PK)) redirect("/admin/penggunaan#padam");
  const [from, to] = a <= b ? [a, b] : [b, a];
  const r = await q<{ n: number }>(`with x as (delete from access_log where ${RANGE_SQL} and ${PK_SQL} returning 1) select count(*)::int n from x`, [from, to, k]);
  redirect(`/admin/penggunaan?ok=${r[0].n}#padam`);
}

type Sp = { d?: string; adm?: string; s?: string; u?: string | string[]; all?: string; dari?: string; hingga?: string; padam?: string; pd?: string; ph?: string; pk?: string; ok?: string };

export default async function Penggunaan({ searchParams }: { searchParams: Promise<Sp> }) {
  await requireUser(["admin"]);
  const sp = await searchParams;
  const custom = sp.d === "tarikh";
  const days = PERIODS.some(([v]) => v === sp.d) ? Number(sp.d) : 30;
  const today = ymd(new Date());
  // Date range (Malaysia dates, both days included): a preset counts back from today; "Pilih tarikh" uses Dari / Hingga
  let start = addDays(today, -(days - 1)), end = today;
  if (custom) {
    start = isYmd(sp.dari) ? sp.dari! : addDays(today, -29);
    end = isYmd(sp.hingga) ? sp.hingga! : today;
    if (start > end) [start, end] = [end, start];
  }
  const adm = sp.adm === "1";
  const unitF = picks(sp.u).join(",");

  // Keep 12 months only
  await q(`delete from access_log where at < now() - interval '12 months'`);

  // $1 = first day, $4 = last day (both included, Malaysia time)
  const P = [start, adm, unitF, end];
  const IN = (x: string) => `${x} >= ($1::date)::timestamp at time zone '${TZ}' and ${x} < ($4::date + 1)::timestamp at time zone '${TZ}'`;
  const WHO = `($2::boolean or s.role <> 'admin') and ($3::text = '' or coalesce(s.unit, '—') = any(string_to_array($3::text, ',')))`;
  const F = `${IN("a.at")} and ${WHO}`;

  const [[tot], [base], daily, heat, units, roles, pages, downloads, people, idle, unitList, [first]] = await Promise.all([
    q<{ users: number; login: number; view: number; download: number; upload: number; today: number }>(
      `select count(distinct a.staff_id)::int users,
         count(*) filter (where kind = 'login')::int login, count(*) filter (where kind = 'view')::int view,
         count(*) filter (where kind = 'download')::int download, count(*) filter (where kind = 'upload')::int upload,
         count(distinct a.staff_id) filter (where (a.at at time zone '${TZ}')::date = (now() at time zone '${TZ}')::date)::int today
       from access_log a join staff s on s.id = a.staff_id where ${F}`, P),
    q<{ staff: number }>(`select count(*)::int staff from staff s where s.active and $1::date <= $4::date and ${WHO}`, P),
    q<{ day: string; users: number; acts: number }>(
      `with d as (select generate_series($1::date, $4::date, interval '1 day')::date dd)
       select to_char(d.dd, 'YYYY-MM-DD') as day, count(distinct a.staff_id)::int users, count(a.id)::int acts
       from d left join (access_log a join staff s on s.id = a.staff_id and ${WHO}) on (a.at at time zone '${TZ}')::date = d.dd
       group by d.dd order by d.dd`, P),
    q<{ dow: number; hr: number; n: number }>(
      `select extract(isodow from a.at at time zone '${TZ}')::int dow, extract(hour from a.at at time zone '${TZ}')::int hr, count(*)::int n
       from access_log a join staff s on s.id = a.staff_id where ${F} and kind in ('login','view') group by 1, 2`, P),
    q<{ unit: string; jabatan: string | null; staff: number; users: number; login: number; view: number; download: number }>(
      `select coalesce(s.unit, '—') unit, max(u.jabatan) jabatan, count(distinct s.id)::int staff, count(distinct a.staff_id)::int users,
         count(a.id) filter (where a.kind = 'login')::int login, count(a.id) filter (where a.kind = 'view')::int view,
         count(a.id) filter (where a.kind in ('download','upload'))::int download
       from staff s left join unit u on u.code = s.unit
       left join access_log a on a.staff_id = s.id and ${IN("a.at")}
       where s.active and ${WHO} group by 1 order by count(distinct a.staff_id)::float / greatest(count(distinct s.id), 1) desc, 1`, P),
    q<{ role: Role; staff: number; users: number; login: number; view: number }>(
      `select s.role, count(distinct s.id)::int staff, count(distinct a.staff_id)::int users,
         count(a.id) filter (where a.kind = 'login')::int login, count(a.id) filter (where a.kind = 'view')::int view
       from staff s left join access_log a on a.staff_id = s.id and ${IN("a.at")}
       where s.active and ${WHO} group by 1 order by 3 desc`, P),
    q<{ page: string; n: number; users: number }>(
      `select page, count(*)::int n, count(distinct a.staff_id)::int users from access_log a join staff s on s.id = a.staff_id
       where ${F} and kind = 'view' group by 1 order by 2 desc limit 20`, P),
    q<{ page: string; kind: string; n: number; users: number }>(
      `select page, kind, count(*)::int n, count(distinct a.staff_id)::int users from access_log a join staff s on s.id = a.staff_id
       where ${F} and kind in ('download','upload') group by 1, 2 order by 3 desc limit 20`, P),
    q<{ code: string; name: string; unit: string | null; role: Role; login: number; view: number; download: number; device: string | null; last: Date }>(
      `select s.code, s.name, s.unit, s.role,
         count(*) filter (where kind = 'login')::int login, count(*) filter (where kind = 'view')::int view,
         count(*) filter (where kind in ('download','upload'))::int download,
         mode() within group (order by a.device) device, max(a.at) last
       from access_log a join staff s on s.id = a.staff_id where ${F} group by s.id order by last desc`, P),
    q<{ code: string; name: string; unit: string | null; ever: Date | null }>(
      `select s.code, s.name, s.unit, (select max(at) from access_log x where x.staff_id = s.id) ever
       from staff s where s.active and ${WHO}
         and not exists (select 1 from access_log a where a.staff_id = s.id and ${IN("a.at")})
       order by s.unit nulls last, s.name`, P),
    q<{ unit: string }>(`select distinct coalesce(unit, '—') unit from staff where active order by 1`),
    q<{ at: Date | null }>(`select min(at) at from access_log`),
  ]);

  // Delete: first show how many records match, then ask to confirm
  const pk = sp.pk && sp.pk in PK ? sp.pk : "semua";
  let pd = isYmd(sp.pd) ? sp.pd! : "", ph = isYmd(sp.ph) ? sp.ph! : "";
  if (pd && ph && pd > ph) [pd, ph] = [ph, pd];
  const toDelete = sp.padam && pd && ph
    ? (await q<{ n: number }>(`select count(*)::int n from access_log where ${RANGE_SQL} and ${PK_SQL}`, [pd, ph, pk]))[0].n : null;

  const detail = sp.s ? await q<{ at: Date; kind: string; page: string; path: string | null; role: Role | null; device: string | null }>(
    `select a.at, a.kind, a.page, a.path, a.role, a.device from access_log a join staff s on s.id = a.staff_id
     where s.code = $1 order by a.at desc limit 100`, [sp.s]) : [];
  const detailWho = sp.s ? (await q<{ code: string; name: string; unit: string | null; role: Role }>(`select code, name, unit, role from staff where code = $1`, [sp.s]))[0] : undefined;

  const link = (o: Partial<Sp>) => {
    const p = new URLSearchParams();
    const v = { d: custom ? "tarikh" : String(days), dari: custom ? start : "", hingga: custom ? end : "", adm: adm ? "1" : "", u: unitF, all: sp.all ?? "", ...o };
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, String(x));
    return `/admin/penggunaan?${p}`;
  };
  const csv = `/api/penggunaan?${new URLSearchParams({ dari: start, hingga: end, adm: adm ? "1" : "", u: unitF })}`;
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "—");
  const scopeTxt = `${custom ? rangeTxt(start, end) : PERIODS.find(([v]) => Number(v) === days)?.[1]}${unitF ? ` · ${unitF === "—" ? "tanpa unit" : title(unitF)}` : ""}${adm ? "" : " · tidak termasuk admin"}`;

  return (
    <>
      <PageHeader title="Penggunaan" sub={<>Siapa menggunakan laman ini, bila dan di mana. {first.at ? <>Rekod bermula {when(first.at)}; rekod lebih 12 bulan dipadam.</> : "Belum ada rekod."} Pratonton &ldquo;lihat sebagai&rdquo; oleh admin tidak dikira.</>}>
        <Filters>
          <select name="d" defaultValue={custom ? "tarikh" : String(days)} className="input">{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="tarikh">Pilih tarikh</option></select>
          {custom && <>
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">Dari<input type="date" name="dari" defaultValue={start} max={today} className="input w-auto" /></label>
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">Hingga<input type="date" name="hingga" defaultValue={end} max={today} className="input w-auto" /></label>
          </>}
          <MultiSelect name="u" value={pick(unitF, unitList.map((r) => r.unit))} all="Semua unit" label="Unit" options={unitList.map((r) => ({ value: r.unit, label: r.unit === "—" ? "Tanpa unit" : title(r.unit) }))} />
          <select name="adm" defaultValue={adm ? "1" : ""} className="input"><option value="">Tanpa admin</option><option value="1">Termasuk admin</option></select>
        </Filters>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Pengguna aktif" value={tot.users} sub={`${pct(tot.users, base.staff)} daripada ${base.staff} staf`} />
        <Stat label="Aktif hari ini" value={tot.today} sub="staf berbeza" />
        <Stat label="Log masuk" value={tot.login} sub={scopeTxt} />
        <Stat label="Paparan halaman" value={tot.view} sub={tot.users ? `${Math.round(tot.view / tot.users)} setiap pengguna` : "—"} />
        <Stat label="Muat turun" value={tot.download} sub="PDF, Excel, CSV" />
        <Stat label="Muat naik" value={tot.upload} sub="diagnostik dan data" />
      </div>

      <Card title="Pengguna aktif setiap hari" className="mt-6" hint="Bilangan staf berbeza yang membuka laman ini pada hari itu.">
        <DailyBars rows={daily} />
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Mengikut unit" hint="Staf aktif dalam unit itu, dan berapa ramai yang menggunakan laman ini dalam tempoh dipilih.">
          <div className="-mx-5 overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Unit</th><th className="text-right">Guna</th><th className="text-right">Log masuk</th><th className="text-right">Paparan</th><th className="text-right">Muat turun</th></tr></thead>
              <tbody>{units.map((r) => (
                <tr key={r.unit}>
                  <td><Link href={link({ u: r.unit })} className="font-semibold text-navy-900 hover:underline">{r.unit === "—" ? "Tanpa unit" : title(r.unit)}</Link>{r.jabatan && <span className="block text-xs text-muted">{title(r.jabatan)}</span>}</td>
                  <td className="text-right tabular-nums"><Usage a={r.users} b={r.staff} /></td>
                  <td className="text-right tabular-nums">{r.login}</td><td className="text-right tabular-nums">{r.view}</td><td className="text-right tabular-nums">{r.download}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-6">
          <Card title="Mengikut peranan">
            <div className="-mx-5 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Peranan</th><th className="text-right">Guna</th><th className="text-right">Log masuk</th><th className="text-right">Paparan</th></tr></thead>
                <tbody>{roles.map((r) => (
                  <tr key={r.role}><td className="font-semibold text-navy-900">{ROLE_LABEL[r.role]}</td><td className="text-right tabular-nums"><Usage a={r.users} b={r.staff} /></td>
                    <td className="text-right tabular-nums">{r.login}</td><td className="text-right tabular-nums">{r.view}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          <Card title="Waktu penggunaan" hint="Log masuk dan paparan mengikut hari dan jam (waktu Malaysia). Lebih gelap = lebih aktif.">
            <Heatmap cells={heat} />
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Halaman paling dibuka">
          {!pages.length ? <Empty>Belum ada paparan.</Empty> : <BarList rows={pages.map((p) => ({ label: p.page, n: p.n, sub: `${p.users} staf` }))} />}
        </Card>
        <Card title="Muat turun dan muat naik">
          {!downloads.length ? <Empty>Belum ada muat turun.</Empty> : <BarList rows={downloads.map((p) => ({ label: p.page, n: p.n, sub: `${p.users} staf${p.kind === "upload" ? " · muat naik" : ""}` }))} />}
        </Card>
      </div>

      <Card id="staf" title="Mengikut staf" className="mt-6" hint="Staf yang menggunakan laman ini dalam tempoh dipilih, terkini dahulu. Tekan nama untuk aktiviti terkini."
        action={<a href={csv} className="btn-ghost whitespace-nowrap text-xs">Muat turun CSV</a>}>
        {!people.length ? <Empty>Belum ada aktiviti dalam tempoh ini.</Empty> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Staf</th><th>Unit</th><th>Peranan</th><th className="text-right">Log masuk</th><th className="text-right">Paparan</th><th className="text-right">Muat turun</th><th>Peranti</th><th>Terakhir</th></tr></thead>
              <tbody>{(sp.all ? people : people.slice(0, 30)).map((r) => (
                <tr key={r.code} className={sp.s === r.code ? "bg-amber-50" : ""}>
                  <td><Link href={link({ s: r.code }) + "#aktiviti"} className="hover:underline"><b className="text-navy-900">{r.code}</b> <span className="text-xs">{r.name}</span></Link></td>
                  <td className="text-xs">{r.unit ? title(r.unit) : "—"}</td><td className="text-xs">{ROLE_LABEL[r.role]}</td>
                  <td className="text-right tabular-nums">{r.login}</td><td className="text-right tabular-nums">{r.view}</td><td className="text-right tabular-nums">{r.download}</td>
                  <td className="text-xs capitalize">{r.device ?? "—"}</td><td className="whitespace-nowrap text-xs text-muted">{when(r.last)}</td>
                </tr>
              ))}</tbody>
            </table>
            {!sp.all && people.length > 30 && (
              <p className="px-5 pt-3 text-sm"><Link href={link({ all: "1" }) + "#staf"} className="font-semibold text-navy-700 hover:underline">Papar semua {people.length} staf</Link></p>
            )}
          </div>
        )}
      </Card>

      {detailWho && (
        <Card id="aktiviti" title={`Aktiviti terkini: ${detailWho.code}`} className="mt-6 scroll-mt-16"
          hint={`${detailWho.name} · ${detailWho.unit ? title(detailWho.unit) : "tanpa unit"} · ${ROLE_LABEL[detailWho.role]} · 100 rekod terakhir`}
          action={<Link href={link({ s: "" }) + "#staf"} className="btn-ghost text-xs">Tutup</Link>}>
          {!detail.length ? <Empty>Belum ada aktiviti.</Empty> : (
            <div className="-mx-5 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Masa</th><th>Jenis</th><th>Halaman</th><th>Pilihan</th><th>Peranti</th></tr></thead>
                <tbody>{detail.map((e, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap text-xs">{when(e.at)}</td>
                    <td className="text-xs">{KIND[e.kind]}{e.role && e.role !== detailWho.role ? <span className="text-muted"> · sebagai {ROLE_LABEL[e.role]}</span> : null}</td>
                    <td className="font-medium text-navy-900">{e.page}</td>
                    <td className="max-w-[16rem] truncate text-xs text-muted" title={e.path ?? ""}>{e.path?.includes("?") ? decodeURIComponent(e.path.split("?")[1]).replace(/&/g, " · ") : ""}</td>
                    <td className="text-xs capitalize">{e.device ?? "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card title={`Tiada aktiviti dalam tempoh ini · ${idle.length} staf`} className="mt-6" hint={`Staf aktif yang tidak membuka laman ini dalam tempoh dipilih. "Belum pernah" = tiada rekod langsung sejak rekod bermula.`}>
        {!idle.length ? <Empty>Semua staf telah menggunakan laman ini.</Empty> : (
          <div className="columns-1 gap-6 text-sm sm:columns-2 xl:columns-3">
            {idle.map((r) => (
              <p key={r.code} className="break-inside-avoid py-1">
                <b className="text-navy-900">{r.code}</b> <span className="text-xs">{r.name}</span>
                <span className="block text-xs text-muted">{r.unit ? title(r.unit) : "Tanpa unit"} · {r.ever ? `terakhir ${when(r.ever)}` : "belum pernah"}</span>
              </p>
            ))}
          </div>
        )}
      </Card>

      <Card id="padam" title="Padam rekod" className="mt-6 scroll-mt-16" hint="Padam rekod penggunaan antara dua tarikh (termasuk kedua-dua hari), untuk semua staf. Rekod yang dipadam tidak boleh dikembalikan.">
        {sp.ok !== undefined && <p className="mb-4 rounded-xl bg-navy-50 px-3 py-2 text-sm text-navy-900">{sp.ok} rekod telah dipadam.</p>}
        {toDelete !== null ? (
          <div className="rounded-xl border border-kred-600/30 bg-kred-50 p-4">
            <p className="text-sm text-navy-900"><b>{toDelete}</b> rekod ({PK[pk].toLowerCase()}) dari {rangeTxt(pd, ph)} akan dipadam.</p>
            {toDelete > 0 ? (
              <form action={purge} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="pd" value={pd} /><input type="hidden" name="ph" value={ph} /><input type="hidden" name="pk" value={pk} />
                <button className="btn !bg-kred-600 hover:!bg-kred-700">Padam {toDelete} rekod</button>
                <Link href={link({}) + "#padam"} className="btn-ghost">Batal</Link>
              </form>
            ) : <Link href={link({}) + "#padam"} className="btn-ghost mt-3 inline-flex">Kembali</Link>}
          </div>
        ) : (
          <form method="get" action="/admin/penggunaan#padam" className="flex flex-wrap items-end gap-3">
            {Object.entries({ d: custom ? "tarikh" : String(days), dari: custom ? start : "", hingga: custom ? end : "", adm: adm ? "1" : "", u: unitF }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
            <input type="hidden" name="padam" value="1" />
            <label className="text-xs text-muted">Dari<input type="date" name="pd" required max={today} defaultValue={first.at ? ymd(new Date(first.at)) : today} className="input mt-1 w-auto" /></label>
            <label className="text-xs text-muted">Hingga<input type="date" name="ph" required max={today} defaultValue={today} className="input mt-1 w-auto" /></label>
            <label className="text-xs text-muted">Jenis<select name="pk" defaultValue="semua" className="input mt-1 w-auto">{Object.entries(PK).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <button className="btn-ghost">Semak</button>
          </form>
        )}
      </Card>
    </>
  );
}

/** "12 / 20" with a small meter. */
function Usage({ a, b }: { a: number; b: number }) {
  const p = b ? a / b : 0;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-navy-50 sm:block"><span className="block h-full rounded-full bg-navy-600" style={{ width: `${Math.round(p * 100)}%` }} /></span>
      <span className="whitespace-nowrap">{a} / {b}</span>
    </span>
  );
}

function DailyBars({ rows }: { rows: { day: string; users: number; acts: number }[] }) {
  // A long period is shown by week so bars stay readable
  const weekly = rows.length > 90;
  const data = weekly
    ? rows.reduce<{ day: string; users: number; acts: number }[]>((acc, r, i) => {
        if (i % 7 === 0) acc.push({ day: r.day, users: 0, acts: 0 });
        const w = acc[acc.length - 1]; w.users = Math.max(w.users, r.users); w.acts += r.acts; return acc;
      }, [])
    : rows;
  const max = Math.max(1, ...data.map((r) => r.users));
  const lab = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("ms-MY", { day: "numeric", month: "short" });
  const every = Math.ceil(data.length / 6);
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]">
        {data.map((r) => (
          <div key={r.day} className="group relative flex h-full flex-1 items-end" title={`${lab(r.day)}${weekly ? " (minggu)" : ""}: ${r.users} staf · ${r.acts} aktiviti`}>
            <div className="w-full rounded-t-[3px] bg-navy-600 transition-colors group-hover:bg-kgold" style={{ height: `${(r.users / max) * 100}%`, minHeight: r.users ? 3 : 0 }} />
            {r.users === max && max > 0 && <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-semibold text-navy-900">{r.users}</span>}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-muted">
        {data.map((r, i) => <span key={r.day} className="flex-1 overflow-visible whitespace-nowrap">{i % every === 0 ? lab(r.day) : ""}</span>)}
      </div>
      {weekly && <p className="mt-2 text-xs text-muted">Setiap bar = satu minggu (bilangan staf tertinggi dalam sehari).</p>}
    </div>
  );
}

function Heatmap({ cells }: { cells: { dow: number; hr: number; n: number }[] }) {
  const max = Math.max(1, ...cells.map((c) => c.n));
  const at = (d: number, h: number) => cells.find((c) => c.dow === d && c.hr === h)?.n ?? 0;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[2px] text-[10px]">
        <thead><tr><th />{hours.map((h) => <th key={h} className="w-5 font-normal text-muted">{h % 3 === 0 ? h : ""}</th>)}</tr></thead>
        <tbody>{DAYS.map((d, i) => (
          <tr key={d}>
            <th className="pr-1 text-left font-semibold text-navy-900">{d}</th>
            {hours.map((h) => { const n = at(i + 1, h); return (
              <td key={h} title={`${d}, ${String(h).padStart(2, "0")}:00: ${n}`} className="h-5 w-5 rounded-[3px]"
                style={{ background: n ? `rgba(44,54,145,${0.15 + 0.85 * (n / max)})` : "#f2f3f8" }} />
            ); })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function BarList({ rows }: { rows: { label: string; n: number; sub: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label + r.sub}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-navy-900">{r.label}</span>
            <span className="whitespace-nowrap tabular-nums"><b className="text-navy-900">{r.n}</b> <span className="text-xs text-muted">· {r.sub}</span></span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-navy-50"><div className="h-full rounded-full bg-navy-600" style={{ width: `${(r.n / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
