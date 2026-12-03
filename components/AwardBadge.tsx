/** XPRO award marks. "bmkpm" = Anugerah 1 (above BMKPM min), "top5" = Anugerah 2 (top 5 min NG). */
export function AwardIcon({ kind, className = "h-4 w-4" }: { kind: "bmkpm" | "top5"; className?: string }) {
  return kind === "top5" ? (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M7 3h10v5a5 5 0 0 1-10 0z" fill="#f5c518" stroke="#8a6a00" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M7 5H4v1.5A3.5 3.5 0 0 0 7.5 10M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10" fill="none" stroke="#8a6a00" strokeWidth="1.4" />
      <path d="M12 13v4m-4 4h8l-1-4H9z" fill="#f5c518" stroke="#8a6a00" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M8 2h3l1 5-3 1zM16 2h-3l-1 5 3 1z" fill="#3b47b0" />
      <circle cx="12" cy="15" r="6.5" fill="#2c3691" stroke="#141a4d" strokeWidth="1.2" />
      <path d="m12 11.6 1.05 2.13 2.35.34-1.7 1.66.4 2.34L12 17l-2.1 1.1.4-2.34-1.7-1.66 2.35-.34z" fill="#ffe500" />
    </svg>
  );
}

export function AwardBadge({ kind, children }: { kind: "bmkpm" | "top5"; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${kind === "top5"
      ? "border-amber-300 bg-amber-50 text-kgold-ink" : "border-navy-100 bg-navy-50 text-navy-800"}`}>
      <AwardIcon kind={kind} />{children}
    </span>
  );
}
