import { revalidatePath } from "next/cache";
import { requireUser, ROLE_LABEL, type Role } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

const ROLES = Object.keys(ROLE_LABEL) as Role[];

async function save(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const id = Number(formData.get("id"));
  const role = String(formData.get("role")) as Role;
  const unit = String(formData.get("unit") || "") || null;
  if (!ROLES.includes(role)) return;
  await q(`update app_user set role = $2, unit = $3 where id = $1`, [id, role, unit]);
  revalidatePath("/admin/users");
}

async function add(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  const name = String(formData.get("name") ?? "").trim().toUpperCase();
  const role = String(formData.get("role")) as Role;
  const unit = String(formData.get("unit") || "") || null;
  if (!name || !ROLES.includes(role)) return;
  await q(`insert into app_user(name, role, unit) values ($1,$2,$3)
           on conflict (name) do update set role = excluded.role, unit = excluded.unit, active = true`,
    [name, role, unit]);
  revalidatePath("/admin/users");
}

async function toggle(formData: FormData) {
  "use server";
  await requireUser(["admin"]);
  await q(`update app_user set active = not active where id = $1`, [Number(formData.get("id"))]);
  revalidatePath("/admin/users");
}

export default async function Users({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireUser(["admin"]);
  const { s = "" } = await searchParams;
  const units = (await q<{ code: string }>(`select code from unit order by code`)).map((u) => u.code);
  const users = await q<{ id: number; name: string; role: Role; unit: string | null; active: boolean }>(
    `select id, name, role, unit, active from app_user
     where ($1 = '' or name ilike '%' || $1 || '%' or unit ilike '%' || $1 || '%')
     order by case role when 'admin' then 0 when 'management' then 1 when 'unit_head' then 2 else 3 end, name`,
    [s]);

  const UnitSelect = ({ value }: { value?: string | null }) => (
    <select name="unit" defaultValue={value ?? ""} className="input py-1">
      <option value="">—</option>
      {units.map((u) => <option key={u}>{u}</option>)}
    </select>
  );
  const RoleSelect = ({ value }: { value?: Role }) => (
    <select name="role" defaultValue={value ?? "lecturer"} className="input py-1">
      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
    </select>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Pengguna</h1>
        <p className="mt-1 text-sm text-slate-500">
          Pensyarah ditambah secara automatik semasa import dataset induk. Tetapkan peranan Pengurusan dan Ketua Unit di sini.
        </p>
      </div>

      <form action={add} className="card grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
        <label className="text-sm">Tambah pengguna (nama penuh)<input name="name" className="input mt-1" /></label>
        <label className="text-sm">Peranan<RoleSelect value="management" /></label>
        <label className="text-sm">Unit<UnitSelect /></label>
        <button className="btn">Tambah</button>
      </form>

      <form className="flex gap-2">
        <input name="s" defaultValue={s} placeholder="Cari nama atau unit" className="input max-w-xs" />
        <button className="btn-ghost">Cari</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="tbl">
          <thead><tr><th>Nama</th><th>Peranan</th><th>Unit</th><th></th><th>Status</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "opacity-40"}>
                <td>{u.name}</td>
                <td colSpan={3}>
                  <form action={save} className="flex gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <RoleSelect value={u.role} />
                    <UnitSelect value={u.unit} />
                    <button className="btn-ghost">Simpan</button>
                  </form>
                </td>
                <td>
                  <form action={toggle}>
                    <input type="hidden" name="id" value={u.id} />
                    <button className="text-xs text-slate-500 underline">{u.active ? "Aktif" : "Tidak aktif"}</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
