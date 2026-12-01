import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, signUser } from "@/lib/auth";
import { q } from "@/lib/db";

async function login(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim().toUpperCase();
  const rows = await q<{ id: number }>(`select id from app_user where upper(name) = $1 and active`, [name]);
  if (!rows[0]) redirect("/login?e=1");
  (await cookies()).set(USER_COOKIE, await signUser(rows[0].id), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12,
  });
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const users = await q<{ name: string }>(`select name from app_user where active order by name`);
  return (
    <div className="mx-auto mt-24 max-w-md card">
      <h1 className="text-xl font-semibold text-brand">Log masuk</h1>
      <p className="mt-1 text-sm text-slate-500">Taip dan pilih nama anda.</p>
      <form action={login} className="mt-5 space-y-3">
        <input name="name" list="users" autoFocus className="input" placeholder="Nama penuh" autoComplete="off" />
        <datalist id="users">
          {users.map((u) => <option key={u.name} value={u.name} />)}
        </datalist>
        {e && <p className="text-sm text-red-600">Nama tidak dijumpai. Hubungi admin.</p>}
        <button className="btn w-full">Log masuk</button>
      </form>
    </div>
  );
}
