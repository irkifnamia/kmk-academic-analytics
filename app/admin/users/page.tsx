import { revalidatePath } from "next/cache";
import { dataChanged } from "@/lib/db";
import { redirect } from "next/navigation";
import { requireUser, ROLE_LABEL, COMMITTEES, type Role, type Committee } from "@/lib/session";
import { q } from "@/lib/db";
import { hashPassword, normaliseIc } from "@/lib/password";
import { initials } from "@/lib/importers/datasets";

import { Orbit } from "@/components/ui";
export const dynamic = "force-dynamic";
const ROLES = Object.keys(ROLE_LABEL) as Role[];

async function save(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const role = String(formData.get("role")) as Role;
  if (!ROLES.includes(role)) return;
  await q(`update staff set role = $2, unit = $3 where id = $1`,
    [Number(formData.get("id")), role, String(formData.get("unit") || "") || null]);
  dataChanged();
  revalidatePath("/admin/users");
}

async function resetPw(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const ic = normaliseIc(String(formData.get("ic") ?? ""));
  if (ic.length < 6) redirect("/admin/users?e=ic");
  await q(`update staff set password_hash = $2, password_is_initial = true where id = $1`,
    [Number(formData.get("id")), await hashPassword(ic)]);
  redirect("/admin/users?ok=reset");
}

async function toggleCommittee(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const c = String(formData.get("c"));
  if (!(c in COMMITTEES)) return;
  await q(`update staff set committees = case when $2 = any(committees) then array_remove(committees, $2) else committees || $2 end where id = $1`,
    [Number(formData.get("id")), c]);
  dataChanged();
  revalidatePath("/admin/users");
}

async function toggle(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  await q(`update staff set active = not active where id = $1`, [Number(formData.get("id"))]);
  dataChanged();
  revalidatePath("/admin/users");
}

async function add(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const name = String(formData.get("name") ?? "").trim().toUpperCase();
  const role = String(formData.get("role")) as Role;
  const unit = String(formData.get("unit") || "") || null;
  const ic = normaliseIc(String(formData.get("ic") ?? ""));
  if (!name || !ROLES.includes(role) || ic.length < 6) redirect("/admin/users?e=add");
  const taken = new Set((await q<{ code: string }>(`select code from staff`)).map((r) => r.code));
  const base = String(formData.get("code") || "").trim().toUpperCase() || initials(name);
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}${n}`;
  await q(`insert into staff(code, name, role, unit, password_hash) values ($1,$2,$3,$4,$5)
           on conflict (name) do update set role = excluded.role, unit = excluded.unit, active = true`,
    [code, name, role, unit, await hashPassword(ic)]);
  dataChanged();
  redirect(`/admin/users?ok=add&code=${code}`);
}

export default async function Users({ searchParams }: { searchParams: Promise<{ s?: string; e?: string; ok?: string; code?: string }> }) {
  const me = await requireUser(["admin"]);
  const { s = "", e, ok, code } = await searchParams;
  const units = (await q<{ code: string }>(`select code from unit order by code`)).map((u) => u.code);
  const users = await q<{ id: number; code: string; name: string; role: Role; unit: string | null; active: boolean; password_is_initial: boolean; committees: string[] }>(
    `select id, code, name, role, unit, active, password_is_initial, committees from staff
     where ($1 = '' or name ilike '%' || $1 || '%' or code ilike $1 || '%' or unit ilike '%' || $1 || '%')
     order by array_position(array['admin','management','ketua_jabatan','ketua_unit','lecturer'], role), unit nulls first, name`, [s]);

  const UnitSelect = ({ value, compact }: { value?: string | null; compact?: boolean }) => (
    <select name="unit" defaultValue={value ?? ""} aria-label="Unit"
      className={compact ? "input min-h-8 w-48 shrink-0 px-2 py-1 text-xs" : "input py-1"}>
      <option value="">—</option>
      {units.map((u) => <option key={u}>{u}</option>)}
    </select>
  );
  const RoleSelect = ({ value, compact }: { value?: Role; compact?: boolean }) => (
    <select name="role" defaultValue={value ?? "lecturer"} aria-label="Peranan"
      className={compact ? "input min-h-8 w-32 shrink-0 px-2 py-1 text-xs" : "input py-1"}>
      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
    </select>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Pengguna</h1><Orbit />
        <p className="mt-1 text-sm text-muted">
          Akaun dicipta melalui muat naik <i>Pensyarah</i> di halaman Data, atau satu-satu di sini (cth. Pengarah, TP).
          Pengurusan melihat semua; Ketua Jabatan melihat unit dalam jabatannya; Ketua Unit melihat unitnya; Pensyarah melihat kelas sendiri. Tekan ikon mata di lajur Paparan untuk melihat laman tepat seperti pengguna itu.
        </p>
      </div>
      {ok === "add" && <p className="text-sm text-green-700">✓ Akaun dicipta. Kod log masuk: <b>{code}</b>, kata laluan pertama = NO KP.</p>}
      {ok === "reset" && <p className="text-sm text-green-700">✓ Kata laluan ditetapkan semula kepada NO KP.</p>}
      {e && <p className="text-sm text-red-600">Maklumat tidak lengkap atau NO KP tidak sah.</p>}

      <form action={add} className="card grid gap-3 md:grid-cols-[2fr_0.7fr_1fr_1fr_1fr_auto] md:items-end">
        <label className="text-sm">Nama penuh<input name="name" className="input mt-1" /></label>
        <label className="text-sm">Kod (pilihan)<input name="code" className="input mt-1 uppercase" placeholder="auto" /></label>
        <label className="text-sm">Peranan<RoleSelect value="management" /></label>
        <label className="text-sm">Unit<UnitSelect /></label>
        <label className="text-sm">NO KP<input name="ic" className="input mt-1" /></label>
        <button className="btn">Tambah</button>
      </form>

      <form className="flex gap-2">
        <input name="s" defaultValue={s} placeholder="Cari nama, kod atau unit" className="input max-w-xs" />
        <button className="btn-ghost">Cari</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="tbl [&_td]:px-2 [&_th]:px-2">
          <thead><tr><th>Kod</th><th>Nama</th><th>Kata laluan</th><th>Peranan & unit</th><th>JK</th><th>Status</th><th>Paparan</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "opacity-40"}>
                <td className="font-mono font-medium">{u.code}</td>
                <td>{u.name}</td>
                <td>
                  <form action={resetPw} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <input name="ic" placeholder="NO KP" aria-label="NO KP baharu" className="input min-h-8 w-24 shrink-0 px-2 py-1 text-xs" />
                    <span className="flex flex-col leading-tight">
                      <span className="text-[10px] text-slate-400">{u.password_is_initial ? "NO KP" : "ditukar"}</span>
                      <button className="whitespace-nowrap text-left text-xs underline">Set semula</button>
                    </span>
                  </form>
                </td>
                <td>
                  <form action={save} className="flex flex-nowrap items-center gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <RoleSelect value={u.role} compact /><UnitSelect value={u.unit} compact />
                    <button className="btn-ghost min-h-8 px-2 py-1 text-xs">Simpan</button>
                  </form>
                </td>
                <td>
                  <div className="flex w-44 flex-wrap gap-1">
                    {(Object.keys(COMMITTEES) as Committee[]).map((c) => {
                      const on = u.committees.includes(c);
                      return (
                        <form key={c} action={toggleCommittee}>
                          <input type="hidden" name="id" value={u.id} /><input type="hidden" name="c" value={c} />
                          <button aria-pressed={on} title={on ? `Keluarkan daripada ${COMMITTEES[c]}` : `Lantik ke ${COMMITTEES[c]}`}
                            className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${on ? "border-navy-900 bg-navy-900 text-white" : "border-line text-muted hover:border-navy-300"}`}>
                            {({ xpro: "XPRO unit", xpro_ketua: "Ketua XPRO", kecemerlangan: "Kecemerlangan", sijil: "Sijil" } as const)[c]}
                          </button>
                        </form>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <form action={toggle}>
                    <input type="hidden" name="id" value={u.id} />
                    <button className="text-xs text-muted underline">{u.active ? "Aktif" : "Tidak aktif"}</button>
                  </form>
                </td>
                <td>
                  {u.active && u.id !== me.id && (
                    <form method="post" action="/viewas">
                      <input type="hidden" name="id" value={u.id} />
                      <button className="btn-ghost min-h-8 p-1.5" title={`Lihat sebagai ${u.name}`} aria-label={`Lihat sebagai ${u.name}`}>
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
