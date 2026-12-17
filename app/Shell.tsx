"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

/** Sends one page view to the usage log each time the address (page or filters) changes. */
function ViewTracker() {
  const path = usePathname(), search = useSearchParams().toString();
  useEffect(() => {
    const body = JSON.stringify({ kind: "view", path: path + (search ? `?${search}` : "") });
    try {
      if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" })))
        fetch("/api/track", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    } catch { /* ignore */ }
  }, [path, search]);
  return null;
}

type U = { code: string; name: string; roleLabel: string; role: string; initialPw: boolean; viewedBy?: string; modes?: { role: string; label: string }[]; xpro?: boolean; kecemerlangan?: boolean; sijil?: boolean; jkOnly?: boolean; unit?: boolean; noStaff?: boolean };

/** Ketua Jabatan / Ketua Unit: switch between their own role and the narrower roles they also hold. */
function ModeSwitch({ user, dark }: { user: U; dark?: boolean }) {
  if (!user.modes || user.modes.length < 2) return null;
  return (
    <div className="mt-3">
      <p className={`mb-1.5 text-xs ${dark ? "text-navy-100/60" : "text-muted"}`}>Lihat sebagai</p>
      <div className={`flex gap-1 rounded-lg p-1 ${dark ? "bg-white/5" : "bg-paper"}`}>
        {user.modes.map((m, i) => {
          const on = m.role === user.role;
          return (
            <form key={m.role} method="post" action="/mode" className="flex-1">
              <input type="hidden" name="mode" value={i === 0 ? "self" : m.role} />
              <button aria-pressed={on} className={`w-full rounded-md px-1.5 py-1 text-[11px] font-medium leading-tight transition ${on
                ? dark ? "bg-white text-navy-900" : "bg-navy-900 text-white"
                : dark ? "text-navy-100/80 hover:bg-white/10" : "text-navy-700 hover:bg-white"}`}>{m.label}</button>
            </form>
          );
        })}
      </div>
    </div>
  );
}

const I = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  exam: "M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h5",
  students: "M12 3 2 8l10 5 10-5zM6 10.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-5.5",
  lecturer: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  diag: "M9 4h6v3H9zM7 5H5v16h14V5h-2M8.5 14l2.5 2.5 4.5-5",
  upload: "M12 16V4m0 0-4 4m4-4 4 4M4 20h16",
  data: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3",
  key: "M15 7a4 4 0 1 1-3.5 6L3 21v-3h3v-3h3l2.5-2.5A4 4 0 0 1 15 7z",
  out: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  cert: "M4 4h16v12H4zM8 8h8M8 11h5M15 16v5l2-1.5 2 1.5v-5",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 22l5-3 5 3-1.2-8.1",
  star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  unit: "M3 21h18M5 21V8l7-4 7 4v13M9 21v-4h6v4M9 10h.01M15 10h.01M9 14h.01M15 14h.01",
  tov: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01",
  usage: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  kelas: "M3 5h18v14H3zM3 10h18M9 10v9M15 10v9",
  ask: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM8.5 11h.01M12 11h.01M15.5 11h.01",
  guide: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M9 7h6M9 11h6",
};
function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={d} /></svg>;
}

/** Pages shown in the phone's bottom bar (plus "Lagi"). */
const BAR = 5;

export default function Shell({ user, children }: { user: U | null; children: React.ReactNode }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  if (!user || path.startsWith("/login")) return <main className="min-h-screen">{children}</main>;

  const isLect = user.role === "lecturer";
  const isAdmin = user.role === "admin";
  const main = [
    { href: "/", label: "Ringkasan", icon: I.home },
    { href: "/tov", label: "TOV", icon: I.tov },
    { href: "/exam", label: "PSPM", icon: I.exam },
    ...(user.unit ? [{ href: "/unit", label: "Unit", icon: I.unit }] : []),
    ...(user.jkOnly || user.noStaff ? [] : [{ href: "/lecturers", label: isLect ? "Prestasi saya" : "Pensyarah", short: isLect ? "Saya" : "Pensyarah", icon: I.lecturer }]),
    { href: "/students", label: "Pelajar", icon: I.students },
    { href: "/kelas", label: "Kelas", icon: I.kelas },
    { href: "/diagnostic", label: "Diagnostik", icon: I.diag },
    { href: "/trends", label: "Trend", icon: I.trend },
    { href: "/tanya", label: "Tanya data", short: "Tanya", icon: I.ask },
    ...(user.xpro ? [{ href: "/xpro", label: "XPRO", icon: I.award }] : []),
    ...(user.kecemerlangan ? [{ href: "/kecemerlangan", label: "Kecemerlangan", icon: I.star }] : []),
    ...(user.sijil ? [{ href: "/sijil", label: "Sijil", icon: I.cert }] : []),
    { href: "/guide", label: "Panduan", icon: I.guide },
  ];
  // Admin: all data and users. Ketua Unit and lecturers: diagnostic upload only (same Data page)
  const admin = isAdmin ? [{ href: "/admin/data", label: "Data", icon: I.data }, { href: "/admin/users", label: "Pengguna", icon: I.users }, { href: "/admin/penggunaan", label: "Penggunaan", icon: I.usage }]
    : user.role === "ketua_unit" || (isLect && !user.jkOnly) ? [{ href: "/admin/data", label: "Muat naik diagnostik", icon: I.upload }] : [];
  // Phone: bottom bar Ringkasan, TOV, Diagnostik, PSPM, Saya; "Lagi" starts with Panduan, Unit, Kelas, Pelajar.
  // Without a Saya / Pensyarah page (Akses Pelajar, JK only), Pelajar takes the fifth place.
  const byHref = new Map(main.map((m) => [m.href, m]));
  const barPick = ["/", "/tov", "/diagnostic", "/exam", "/lecturers", "/students"].filter((h) => byHref.has(h)).slice(0, BAR);
  const bar = barPick.map((h) => byHref.get(h)!);
  const moreFirst = ["/guide", "/unit", "/kelas", "/students"].filter((h) => byHref.has(h) && !barPick.includes(h));
  const moreItems = [...moreFirst.map((h) => byHref.get(h)!), ...main.filter((m) => !barPick.includes(m.href) && !moreFirst.includes(m.href))];
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const NavLink = ({ href, label, icon }: { href: string; label: string; icon: string }) => (
    <Link href={href} aria-current={active(href) ? "page" : undefined}
      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition [@media(max-height:820px)]:py-1.5 ${
        active(href) ? "glass-pill text-white" : "text-navy-100/80 hover:bg-white/[.07] hover:text-white"}`}>
      {active(href) && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-kgold" />}
      <Icon d={icon} />{label}
    </Link>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      {!user.viewedBy && <Suspense fallback={null}><ViewTracker /></Suspense>}
      {/* Desktop sidebar */}
      <aside className="glass-side side-scroll fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto overscroll-contain px-4 py-5 lg:flex">
        <Link href="/" className="flex items-center gap-3 px-2">
          <span className="rounded-full bg-white p-1"><Image src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" width={40} height={40} priority /></span>
          <span className="leading-tight">
            <span className="block text-sm font-bold text-white">KMK Academic Analytics</span>
            <span className="block text-xs text-navy-100/70">Kolej Matrikulasi Kedah</span>
          </span>
        </Link>
        <nav className="mt-8 space-y-1 [@media(max-height:820px)]:mt-4">{main.map((m) => <NavLink key={m.href} {...m} />)}</nav>
        {admin.length > 0 && (
          <>
            <p className="mt-6 px-3 text-xs font-medium text-navy-100/50 [@media(max-height:820px)]:mt-4">{isAdmin ? "Pentadbiran" : "Data"}</p>
            <nav className="mt-2 space-y-1">{admin.map((m) => <NavLink key={m.href} {...m} />)}</nav>
          </>
        )}
        {/* On short screens the sidebar scrolls, so the account box and Log keluar stay reachable */}
        <div className="h-4 shrink-0" />
        <div className="mt-auto shrink-0 rounded-xl bg-white/5 p-3">
          <p className="truncate text-sm font-semibold text-white">{user.name}</p>
          <p className="text-xs text-navy-100/70">{user.code} · {user.roleLabel}</p>
          <ModeSwitch user={user} dark />
          <div className="mt-3 flex gap-2">
            <Link href="/password" className="flex-1 rounded-lg bg-white/10 px-2 py-1.5 text-center text-xs text-white hover:bg-white/15">Kata laluan</Link>
            <a href="/logout" className="flex-1 rounded-lg bg-white/10 px-2 py-1.5 text-center text-xs text-white hover:bg-white/15">Log keluar</a>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <Image src="/kmk-logo.png" alt="Logo KMK" width={32} height={32} priority />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-bold text-navy-900">KMK Academic Analytics</p>
          <p className="truncate text-xs text-muted">{user.code} · {user.roleLabel}</p>
        </div>
      </header>

      {user.viewedBy && (
        <div className="no-print bg-kgold text-navy-950">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-1.5 text-xs sm:px-8 sm:text-sm">
            <p className="min-w-0 truncate"><span className="font-semibold">Paparan: {user.name}</span> <span className="text-navy-900/70">({user.code} · {user.roleLabel})</span></p>
            <form method="post" action="/viewas/stop" className="shrink-0"><button className="rounded-full bg-navy-900 px-3 py-1 text-xs font-semibold text-white">Kembali<span className="hidden sm:inline"> ke admin ({user.viewedBy})</span></button></form>
          </div>
        </div>
      )}

      {user.initialPw && !user.viewedBy && (
        <div className="no-print border-b border-amber-200 bg-amber-50 text-sm text-amber-900">
          <div className="mx-auto max-w-7xl px-4 py-2 sm:px-8">
            Anda masih menggunakan nombor KP sebagai kata laluan. <Link href="/password" className="font-semibold underline">Tukar kata laluan</Link>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-8 lg:pb-12 lg:pt-8">{children}</main>

      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 bg-white/75 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgba(27,34,102,.25)] backdrop-blur-xl lg:hidden" aria-label="Menu utama">
        <div className="relative grid grid-cols-6">
          {(() => {
            const i = more ? BAR : bar.findIndex((m) => active(m.href));
            return i < 0 ? null : (
              <span aria-hidden className="pointer-events-none absolute inset-y-1.5 w-1/6 transition-[left] duration-500 ease-[cubic-bezier(.3,1.35,.45,1)]" style={{ left: `${(i * 100) / 6}%` }}>
                <span className="mx-auto block h-full w-[84%] rounded-2xl bg-navy-100/80 ring-1 ring-white/70" />
                <span className="absolute bottom-0.5 left-1/2 h-1 w-5 -translate-x-1/2 rounded-full bg-kgold shadow-[0_0_8px_rgba(255,229,0,.8)]" />
              </span>
            );
          })()}
          {bar.map((m) => (
            <Link key={m.href} href={m.href} aria-current={active(m.href) ? "page" : undefined}
              className={`relative flex min-w-0 flex-col items-center gap-0.5 truncate py-2 text-[11px] font-medium transition-colors ${active(m.href) ? "text-navy-800" : "text-muted"}`}>
              <span className={`rounded-full px-2.5 py-1 transition-transform duration-300 ${active(m.href) ? "-translate-y-0.5" : ""}`}><Icon d={m.icon} /></span>
              {m.short ?? m.label}
            </Link>
          ))}
          <button onClick={() => setMore(true)} className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${more ? "text-navy-800" : "text-muted"}`}>
            <span className="rounded-full px-2.5 py-1"><Icon d={I.more} /></span>Lagi
          </button>
        </div>
      </nav>

      {more && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Menu lain">
          <button className="absolute inset-0 bg-navy-950/40" onClick={() => setMore(false)} aria-label="Tutup menu" />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
            <p className="px-2 text-sm font-semibold text-navy-900">{user.name}</p>
            <div className="px-2"><ModeSwitch user={user} /></div>
            <div className="mt-2 grid gap-1">
              {[...moreItems, ...admin, { href: "/password", label: "Tukar kata laluan", icon: I.key }].map((m) => (
                <Link key={m.href} href={m.href} onClick={() => setMore(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-navy-900 hover:bg-navy-50">
                  <Icon d={m.icon} />{m.label}
                </Link>
              ))}
              <a href="/logout" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-kred-600 hover:bg-kred-50"><Icon d={I.out} />Log keluar</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
