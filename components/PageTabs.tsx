import Link from "next/link";

/** Link tabs at the top of a page view (PSPM: PNGS / Subjek; Kecemerlangan: Gabungan gred / PNGS / GLAM). The open tab lives in the URL. */
export function PageTabs({ label, on, tabs }: { label: string; on: string; tabs: { id: string; label: string; href: string }[] }) {
  return (
    <div role="tablist" aria-label={label} className={`no-print mb-4 grid gap-1.5 ${tabs.length > 2 ? "grid-cols-3 sm:max-w-xl" : "grid-cols-2 sm:max-w-md"}`}>
      {tabs.map((t) => (
        <Link key={t.id} role="tab" aria-selected={on === t.id} href={t.href} scroll={false}
          className={`rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm ${on === t.id
            ? "bg-navy-900 text-white shadow-sm" : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>{t.label}</Link>
      ))}
    </div>
  );
}
