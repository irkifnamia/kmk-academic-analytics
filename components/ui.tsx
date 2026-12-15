import Link from "next/link";

/** The logo's yellow orbit, drawn as a single arc under page titles. */
export function Orbit({ className = "orbit", straight = false }: { className?: string; straight?: boolean }) {
  const d = straight ? "M2 5 H 118" : "M2 8 C 30 -1, 90 -1, 118 6";
  return (
    <svg viewBox="0 0 120 10" className={className} aria-hidden>
      <path d={d} fill="none" stroke="#ffe500" strokeWidth="3" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#2c3691" strokeWidth="1" strokeLinecap="round" opacity=".25" />
    </svg>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 flex-1 lg:min-w-[18rem]">
        <h1 className="page-title">{title}</h1>
        <Orbit />
        {sub && <p className="mt-2 max-w-3xl text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="no-print lg:max-w-[64%]">{children}</div>}
    </div>
  );
}

export { default as Filters } from "./Filters";
export { default as MultiSelect } from "./MultiSelect";
import { CountUp, Ring } from "./motion";

/**
 * A headline figure. With href, the figure opens the students behind it ("Lihat pelajar") and the card gets a small link;
 * sub may hold a second link (e.g. the students who did not reach it).
 */
export function Stat({ label, value, sub, tone, className = "", style, href }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; tone?: "pos" | "neg"; className?: string; style?: React.CSSProperties; href?: string }) {
  const v = <p className={`stat-value ${tone === "neg" ? "!text-kred-600" : ""}`}>{statValue(label, value)}</p>;
  return (
    <div className={`stat ${href ? "group relative" : ""} ${className}`} style={style}>
      <p className="stat-label">{label}</p>
      {href ? <Link href={href} className="block rounded-md decoration-navy-300 underline-offset-4 group-hover:underline" title="Lihat pelajar">{v}</Link> : v}
      {sub && <p className="stat-sub">{sub}</p>}
      {href && <Link href={href} className="no-print mt-1 inline-block text-[11px] font-medium text-navy-700 hover:underline">Lihat pelajar →</Link>}
    </div>
  );
}

/** Plain figures count up; a "Capai sasaran" percentage also gets the yellow ring. */
function statValue(label: React.ReactNode, value: React.ReactNode) {
  if (typeof value !== "string" && typeof value !== "number") return value;
  const pct = typeof label === "string" && /capai sasaran/i.test(label) ? String(value).match(/^(\d+(?:\.\d+)?)%$/) : null;
  return pct
    ? <span className="flex items-center justify-between gap-2"><CountUp value={value} /><Ring pct={Number(pct[1])} size={38} /></span>
    : <CountUp value={value} />;
}

export function Card({ title, hint, action, children, className = "", id, style }: {
  title?: string; hint?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; style?: React.CSSProperties;
  /** Anchor for JumpNav links */
  id?: string;
}) {
  return (
    <section id={id} style={style} className={`card ${id ? "scroll-mt-16" : ""} ${className}`}>
      {(title || action) && (
        <div className="card-head mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="section-title">{title}</h2>}
            {hint && <p className="hint mt-0.5">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** "Lompat ke" chips for long pages: stays at the top while scrolling, links to sections by id. */
export function JumpNav({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="Lompat ke bahagian" className="no-print sticky top-0 z-20 -mx-4 mb-4 mt-6 border-b border-line/70 bg-paper/90 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8">
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {items.map((i) => (
          <a key={i.id} href={`#${i.id}`} className="chip shrink-0 bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50">{i.label}</a>
        ))}
      </div>
    </nav>
  );
}

/** Letterhead shown only when printing / saving as PDF. */
/** Small "›" marking a row that opens the student list. */
export function Go() {
  return <span aria-hidden className="no-print ml-1 text-base leading-none text-navy-300">›</span>;
}

export function PrintHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="print-only mb-6 border-b-2 border-navy-700 pb-3">
      <div className="flex items-center gap-4">
        {/* plain eager <img>: next/image lazy-loads, so a hidden print header never fetched the logo */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kmk-logo.png" alt="Logo Kolej Matrikulasi Kedah" width={56} height={56} loading="eager" decoding="sync" style={{ width: 56, height: 56 }} />
        <div>
          <p className="text-xs font-semibold text-navy-700">KOLEJ MATRIKULASI KEDAH · KMK Academic Analytics</p>
          <p className="text-xl font-bold text-navy-900">{title}</p>
          <p className="text-xs text-muted">{sub}</p>
        </div>
      </div>
    </div>
  );
}

/** Short note explaining that what the user sees is limited by their role (why a list is short or empty). */
export function ScopeNote({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`no-print flex gap-2.5 rounded-xl border border-navy-100 bg-navy-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-navy-900 sm:text-sm ${className}`}>
      <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" strokeLinecap="round" />
      </svg>
      <div>{children}</div>
    </div>
  );
}

/** Full-page explanation when a profile exists but is outside the user's view. */
export function Restricted({ title, children, back }: { title: string; children: React.ReactNode; back: { href: string; label: string } }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-line bg-white p-6 text-center sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-navy-50 text-navy-700">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      </div>
      <h1 className="mt-4 text-lg font-bold text-navy-900">{title}</h1>
      <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
      <a href={back.href} className="btn-ghost mt-5">{back.label}</a>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">{children}</div>;
}

export const fmt = {
  n2: (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Number(v).toFixed(2)),
  n0: (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Math.round(Number(v)).toString()),
  n1: (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Number(v).toFixed(1)),
  pct: (v: unknown) => (v === null || v === undefined || v === "" ? "—" : `${Number(v).toFixed(1)}%`),
  sign: (v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    const r = Math.round(Number(v) * 100) / 100; // no "−0.00": a value that rounds to zero is ±0.00
    return r === 0 ? "±0.00" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(2)}`;
  },
  /** Direction of a difference; within ±0.05 (after rounding to 2 dp) counts as "flat" = about the same as the mean. */
  dir: (v: unknown, eps = 0.05): "pos" | "neg" | "flat" | null => {
    if (v === null || v === undefined || v === "") return null;
    const r = Math.round(Number(v) * 100) / 100;
    return r > eps ? "pos" : r < -eps ? "neg" : "flat";
  },
  tone: (v: unknown, eps = 0.05) => {
    const d = fmt.dir(v, eps);
    return d === "pos" ? "pos font-semibold" : d === "neg" ? "neg font-semibold" : "";
  },
};

/** Kekal A for a card or a table cell: a % only from 5 TOV A students, otherwise the count. */
export function kekalText(kekal: number | null | undefined, tova: number | null | undefined) {
  if (!tova) return "—";
  return tova >= 5 ? `${Math.round((100 * Number(kekal)) / tova)}%` : `${kekal}/${tova}`;
}
export function KekalCell({ kekal, tova }: { kekal: number; tova: number }) {
  if (!tova) return <span className="text-muted">—</span>;
  return tova >= 5
    ? <span className="whitespace-nowrap"><b>{Math.round((100 * kekal) / tova)}%</b> <span className="text-xs text-muted">{kekal}/{tova}</span></span>
    : <span className="whitespace-nowrap">{kekal}/{tova}</span>;
}

/**
 * Kekal A per row as plain bars (prints exactly as on screen). Rows with fewer than 5 TOV A students show the count only.
 * The thin mark on each bar is the KMK % for the same subject and programme.
 */
export function KekalBars({ rows }: { rows: { label: string; kekal: number; tova: number; kmk: number | null; strong?: boolean }[] }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#3b47b0]" />% Kekal A</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 bg-navy-900" />KMK</span>
      </div>
      <div className="space-y-2">
        {rows.map((r) => {
          const pct = r.tova >= 5 ? (100 * r.kekal) / r.tova : null;
          return (
            <div key={r.label} className="grid grid-cols-[132px_1fr_4.5rem] items-center gap-2 text-xs">
              <span className={`truncate text-right ${r.strong ? "font-bold text-navy-900" : "text-muted"}`} title={r.label}>{r.label}</span>
              <div className="relative h-4 rounded bg-navy-50">
                {pct !== null && <div className="h-full rounded bg-[#3b47b0] transition-[width] duration-700" style={{ width: `${pct}%` }} />}
                {r.kmk !== null && <span className="absolute -top-0.5 h-5 w-0.5 bg-navy-900" style={{ left: `${r.kmk}%` }} title={`KMK ${r.kmk.toFixed(0)}%`} />}
              </div>
              <span className="whitespace-nowrap tabular-nums text-navy-900">
                {!r.tova ? <span className="text-muted">tiada TOV A</span> : pct !== null ? <><b>{pct.toFixed(0)}%</b> <span className="text-muted">{r.kekal}/{r.tova}</span></> : <>{r.kekal}/{r.tova}</>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
