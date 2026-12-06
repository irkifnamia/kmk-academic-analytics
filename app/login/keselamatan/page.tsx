import Link from "next/link";
import Image from "next/image";
import Security from "@/components/Security";

export const metadata = { title: "Keselamatan dan privasi" };

/** Public: reachable from the login page before signing in. */
export default function Keselamatan() {
  return (
    <main className="min-h-screen bg-paper px-5 py-10 sm:py-16">
      <div className="mx-auto max-w-2xl">
        <Link href="/login" className="mb-8 inline-flex items-center gap-3">
          <span className="rounded-full bg-white p-1 shadow-sm"><Image src="/kmk-logo.png" alt="" width={36} height={36} /></span>
          <span className="leading-tight">
            <span className="block text-sm font-bold text-navy-900">KMK Academic Analytics</span>
            <span className="block text-xs text-muted">Kolej Matrikulasi Kedah</span>
          </span>
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight text-navy-900">Keselamatan dan privasi</h1>
        <p className="mt-2 text-muted">Laman ini untuk warga kerja KMK sahaja. Berikut cara akaun dan data dilindungi, serta tanggungjawab anda sebagai pengguna.</p>
        <div className="card mt-6 p-5 sm:p-6"><Security /></div>
        <Link href="/login" className="btn mt-6 inline-flex">Kembali ke log masuk</Link>
      </div>
    </main>
  );
}
