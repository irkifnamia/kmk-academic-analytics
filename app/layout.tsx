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
  try { user = await currentUser(); } catch { /* gate/login pages before DB config */ }
  return (
    <html lang="ms">
      <body className="min-h-screen">
        {user && (
          <header className="border-b border-slate-200 bg-white">
            <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
              <Link href="/" className="font-semibold text-brand">KMK Academic Analytics</Link>
              <nav className="flex gap-4 text-sm text-slate-600">
                <Link href="/" className="hover:text-brand">Ringkasan</Link>
                {user.role === "admin" && (
                  <>
                    <Link href="/admin/import" className="hover:text-brand">Import data</Link>
                    <Link href="/admin/users" className="hover:text-brand">Pengguna</Link>
                  </>
                )}
              </nav>
              <div className="ml-auto flex items-center gap-3 text-sm">
                <span className="text-slate-600">
                  {user.name} · <span className="text-slate-400">{ROLE_LABEL[user.role]}</span>
                </span>
                <a href="/logout" className="btn-ghost">Log keluar</a>
              </div>
            </div>
          </header>
        )}
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
