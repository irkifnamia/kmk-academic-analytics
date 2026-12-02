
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
      <div className="min-w-0 flex-1">
        <h1 className="page-title">{title}</h1>
        <Orbit />
        {sub && <p className="mt-2 max-w-3xl text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="no-print lg:shrink-0">{children}</div>}
    </div>
  );
}

export { default as Filters } from "./Filters";

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "pos" | "neg" }) {
  return (
    <div className="stat">
      <p className="stat-label">{label}</p>
      <p className={`stat-value ${tone === "neg" ? "!text-kred-600" : ""}`}>{value}</p>
      {sub && <p className="stat-sub">{sub}</p>}
    </div>
  );
}

export function Card({ title, hint, action, children, className = "" }: {
  title?: string; hint?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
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
          <p className="text-xs font-semibold text-navy-700">KOLEJ MATRIKULASI KEDAH · Analisis Akademik</p>
          <p className="text-xl font-bold text-navy-900">{title}</p>
          <p className="text-xs text-muted">{sub}</p>
        </div>
      </div>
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
