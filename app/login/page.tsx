import Link from "next/link";
import Image from "next/image";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, signUser, pwVersionOf } from "@/lib/auth";
import { q } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { logEvent } from "@/lib/track";
import { currentUser } from "@/lib/session";
import { Orbit } from "@/components/ui";
import "@fontsource-variable/bricolage-grotesque";

const DISPLAY = { fontFamily: "'Bricolage Grotesque Variable', 'Plus Jakarta Sans Variable', sans-serif" };

export const metadata = { title: "Log masuk" };

async function login(formData: FormData) {
  "use server";
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const pw = String(formData.get("password") ?? "");
  const rows = await q<{ id: number; password_hash: string | null; role: string }>(
    `select id, password_hash, role from staff where upper(code) = $1 and active`, [code]);
  const u = rows[0];
  const ok = u && ((await verifyPassword(pw, u.password_hash)) || (await verifyPassword(pw.replace(/-/g, ""), u.password_hash)));
  if (!ok) redirect("/login?e=1");
  (await cookies()).set(USER_COOKIE, await signUser(u.id, await pwVersionOf(u.password_hash)), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12,
  });
  await logEvent(u.id, "login", "Log masuk", null, u.role);
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  // Already signed in: go to the app instead of showing the login form
  let signedIn = false;
  try { signedIn = !!(await currentUser()); } catch { /* DB not ready */ }
  if (signedIn) redirect("/");
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-navy-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <svg className="pointer-events-none absolute -right-56 -top-40 h-[560px] w-[560px] opacity-25" viewBox="0 0 400 400" aria-hidden>
          <ellipse cx="200" cy="200" rx="120" ry="190" transform="rotate(25 200 200)" fill="none" stroke="#ffe500" strokeWidth="3" />
          <ellipse cx="200" cy="200" rx="170" ry="70" transform="rotate(-35 200 200)" fill="none" stroke="#e0242b" strokeWidth="2" />
        </svg>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-white p-1.5"><Image src="/kmk-logo.png" alt="" width={48} height={48} priority /></span>
          <span className="leading-tight">
            <span className="block text-base font-bold text-white">KMK Academic Analytics</span>
            <span className="block text-sm text-navy-100/80">Kolej Matrikulasi Kedah</span>
          </span>
        </div>
        <div className="relative max-w-xl">
          <h1 style={DISPLAY} className="text-[4.25rem] font-extrabold leading-[0.95] tracking-[-0.02em]">Analisis Akademik Menyeluruh</h1>
          <p style={DISPLAY} className="mt-6 text-2xl font-semibold text-kgold">Kolej Matrikulasi Kedah</p>
          <p className="mt-10 flex items-center gap-4 text-base font-medium text-navy-100/90">
            {["Bersepadu", "Berpusat", "Selamat"].map((w, i) => (
              <span key={w} className="flex items-center gap-4">{i > 0 && <span className="h-4 w-px bg-kgold/70" aria-hidden />}{w}</span>
            ))}
          </p>
        </div>
        <p className="text-xs font-semibold tracking-wide text-navy-100/70">© AIMANFIKRI</p>
      </section>

      <section className="flex items-center justify-center bg-paper px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
            <Image src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" width={88} height={88} priority className="lg:hidden" />
            <p className="mt-3 text-sm font-bold text-navy-700 lg:hidden">KMK Academic Analytics</p>
            <h2 className="mt-4 text-2xl font-bold text-navy-900 lg:mt-0">Log masuk</h2>
            <Orbit />
          </div>
          <form action={login} className="space-y-4">
            <label className="block text-sm font-medium text-navy-900">Kod pengguna
              <input name="code" autoFocus autoComplete="username" autoCapitalize="characters" className="input mt-1.5 uppercase" placeholder="AFJ" />
            </label>
            <label className="block text-sm font-medium text-navy-900">Kata laluan
              <input name="password" type="password" autoComplete="current-password" className="input mt-1.5" />
            </label>
            {e && <p className="rounded-xl bg-kred-50 px-3 py-2 text-sm text-kred-700">Kod pengguna atau kata laluan tidak betul.</p>}
            <button className="btn w-full">Log masuk</button>
          </form>
          <p className="mt-10 text-center text-xs text-muted lg:text-left">Untuk warga kerja KMK sahaja.<br /><Link href="/login/keselamatan" className="mt-1 inline-block font-medium text-navy-700 underline underline-offset-2 hover:text-navy-900">Keselamatan dan privasi</Link></p>
        </div>
      </section>
    </div>
  );
}
