import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { currentUser, ROLE_LABEL } from "@/lib/session";

export const metadata: Metadata = {
  title: "KMK Academic Analytics",
  description: "Hub analisis akademik Kolej Matrikulasi Kedah",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let user = null;
  try { user = await currentUser(); } catch { /* login page before DB config */ }
  return (
    <html lang="ms">
      <body className="min-h-screen">
        {user && (
          <header className="border-b border-slate-200 bg-white">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-6 py-3">
              <Link href="/" className="font-semibold text-brand">KMK Academic Analytics</Link>
              <nav className="flex gap-4 text-sm text-slate-600">
                <Link href="/" className="hover:text-brand">Ringkasan</Link>
                <Link href="/exam" className="hover:text-brand">Peperiksaan</Link>
                <Link href="/students" className="hover:text-brand">Pelajar</Link>
                <Link href="/lecturers" className="hover:text-brand">{user.role === "lecturer" ? "Prestasi saya" : "Pensyarah"}</Link>
                <Link href="/trends" className="hover:text-brand">Trend</Link>
                <Link href="/items" className="hover:text-brand">Analisis item</Link>
                {(user.role === "admin" || user.role === "management") && <Link href="/assistant" className="hover:text-brand">Pembantu AI</Link>}
                {user.role === "admin" && (
                  <>
                    <Link href="/admin/data" className="hover:text-brand">Data</Link>
                    <Link href="/admin/users" className="hover:text-brand">Pengguna</Link>
                  </>
                )}
              </nav>
              <div className="ml-auto flex items-center gap-3 text-sm">
                <span className="text-slate-600">
                  {user.code} · {user.name} · <span className="text-slate-400">{ROLE_LABEL[user.role]}</span>
                </span>
                <Link href="/password" className="btn-ghost">Kata laluan</Link>
                <a href="/logout" className="btn-ghost">Log keluar</a>
              </div>
            </div>
          </header>
        )}
        {user?.password_is_initial && (
          <div className="border-b border-amber-200 bg-amber-50 text-sm text-amber-800">
            <div className="mx-auto max-w-6xl px-6 py-2">
              Anda masih menggunakan nombor KP sebagai kata laluan.{" "}
              <Link href="/password" className="underline">Tukar kata laluan</Link> (pilihan).
            </div>
          </div>
        )}
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
