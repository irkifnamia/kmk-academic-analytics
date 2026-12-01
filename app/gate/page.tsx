import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, gateToken } from "@/lib/auth";

async function enter(formData: FormData) {
  "use server";
  const code = String(formData.get("code") ?? "").trim();
  if (!process.env.ACCESS_CODE || code !== process.env.ACCESS_CODE) redirect("/gate?e=1");
  (await cookies()).set(GATE_COOKIE, await gateToken(), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/login");
}

export default async function Gate({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div className="mx-auto mt-24 max-w-sm card">
      <h1 className="text-xl font-semibold text-brand">KMK Academic Analytics</h1>
      <p className="mt-1 text-sm text-slate-500">Untuk warga kerja KMK sahaja. Masukkan kod akses.</p>
      <form action={enter} className="mt-5 space-y-3">
        <input name="code" type="password" autoFocus className="input" placeholder="Kod akses" />
        {e && <p className="text-sm text-red-600">Kod akses tidak sah.</p>}
        <button className="btn w-full">Masuk</button>
      </form>
    </div>
  );
}
