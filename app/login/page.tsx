import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, signUser, pwVersionOf } from "@/lib/auth";
import { q } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

async function login(formData: FormData) {
  "use server";
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const pw = String(formData.get("password") ?? "");
  const rows = await q<{ id: number; password_hash: string | null }>(
    `select id, password_hash from staff where upper(code) = $1 and active`, [code]);
  const u = rows[0];
  // Initial password is the IC number; accept it typed with or without dashes.
  const ok = u && ((await verifyPassword(pw, u.password_hash)) || (await verifyPassword(pw.replace(/-/g, ""), u.password_hash)));
  if (!ok) redirect("/login?e=1");
  (await cookies()).set(USER_COOKIE, await signUser(u.id, await pwVersionOf(u.password_hash)), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12,
  });
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div className="mx-auto mt-24 max-w-sm card">
      <h1 className="text-xl font-semibold text-brand">KMK Academic Analytics</h1>
      <p className="mt-1 text-sm text-slate-500">Untuk warga kerja KMK sahaja.</p>
      <form action={login} className="mt-5 space-y-3">
        <label className="block text-sm">Kod pengguna
          <input name="code" autoFocus autoComplete="username" className="input mt-1 uppercase" placeholder="cth. AFJ" />
        </label>
        <label className="block text-sm">Kata laluan
          <input name="password" type="password" autoComplete="current-password" className="input mt-1" />
        </label>
        <p className="text-xs text-slate-400">Kata laluan pertama ialah nombor kad pengenalan anda.</p>
        {e && <p className="text-sm text-red-600">Kod pengguna atau kata laluan tidak betul.</p>}
        <button className="btn w-full">Log masuk</button>
      </form>
    </div>
  );
}
