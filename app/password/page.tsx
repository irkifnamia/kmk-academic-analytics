import { Orbit } from "@/components/ui";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { realUser } from "@/lib/session";
import { q } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { USER_COOKIE, signUser, pwVersionOf } from "@/lib/auth";

async function change(formData: FormData) {
  "use server";
  const u = await realUser();
  if (!u) redirect("/login");
  const cur = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const again = String(formData.get("again") ?? "");
  const [row] = await q<{ password_hash: string }>(`select password_hash from staff where id = $1`, [u.id]);
  const okCur = (await verifyPassword(cur, row.password_hash)) || (await verifyPassword(cur.replace(/-/g, ""), row.password_hash));
  if (!okCur) redirect("/password?e=cur");
  if (next.length < 8) redirect("/password?e=len");
  if (next !== again) redirect("/password?e=same");
  const hash = await hashPassword(next);
  await q(`update staff set password_hash = $2, password_is_initial = false where id = $1`, [u.id, hash]);
  (await cookies()).set(USER_COOKIE, await signUser(u.id, await pwVersionOf(hash)), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12,
  });
  redirect("/password?ok=1");
}

const ERR: Record<string, string> = {
  cur: "Kata laluan semasa tidak betul.",
  len: "Kata laluan baharu mesti sekurang-kurangnya 8 aksara.",
  same: "Kata laluan baharu tidak sepadan.",
};

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  if (!(await realUser())) redirect("/login");
  const { e, ok } = await searchParams;
  return (
    <div className="mx-auto max-w-md card">
      <h1 className="page-title">Tukar kata laluan</h1><Orbit />
      <p className="mt-1 text-sm text-muted">Pilihan sahaja, tetapi disyorkan supaya tiada orang lain boleh log masuk menggunakan nombor KP anda.</p>
      <form action={change} className="mt-5 space-y-3">
        <input name="current" type="password" className="input" placeholder="Kata laluan semasa" autoComplete="current-password" />
        <input name="next" type="password" className="input" placeholder="Kata laluan baharu (min. 8 aksara)" autoComplete="new-password" />
        <input name="again" type="password" className="input" placeholder="Ulang kata laluan baharu" autoComplete="new-password" />
        {e && <p className="text-sm text-red-600">{ERR[e]}</p>}
        {ok && <p className="text-sm text-green-700">✓ Kata laluan telah ditukar.</p>}
        <button className="btn w-full">Simpan</button>
      </form>
    </div>
  );
}
