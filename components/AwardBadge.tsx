/** XPRO award marks: Emas (gold medal), Opal, Amethyst and Sapphire (gems). */
export type AwardKind = "emas" | "opal" | "amethyst" | "sapphire";

/** Fill, edge and the badge's tint for each award. */
export const AWARD_STYLE: Record<AwardKind, { fill: string; edge: string; light: string; badge: string }> = {
  emas: { fill: "#f5c518", edge: "#8a6a00", light: "#fff3b0", badge: "border-amber-300 bg-amber-50 text-[#7a5c00]" },
  opal: { fill: "#bfe9e4", edge: "#3e8f86", light: "#ffd9ec", badge: "border-teal-200 bg-teal-50 text-teal-800" },
  amethyst: { fill: "#9b6ad6", edge: "#4b2580", light: "#d9c4f5", badge: "border-violet-200 bg-violet-50 text-violet-800" },
  sapphire: { fill: "#2f5fd0", edge: "#14306f", light: "#9fb9f2", badge: "border-blue-200 bg-blue-50 text-blue-800" },
};

export function AwardIcon({ kind, className = "h-4 w-4" }: { kind: AwardKind; className?: string }) {
  const s = AWARD_STYLE[kind];
  if (kind === "emas") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden>
        <path d="M8 2h3l1 5-3 1zM16 2h-3l-1 5 3 1z" fill="#3b47b0" />
        <circle cx="12" cy="15" r="6.5" fill={s.fill} stroke={s.edge} strokeWidth="1.4" />
        <circle cx="12" cy="15" r="3.8" fill="none" stroke={s.edge} strokeWidth="1" opacity="0.6" />
      </svg>
    );
  }
  // Cut gem: crown, girdle and pavilion facets
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M7 4h10l4 5-9 12L3 9z" fill={s.fill} stroke={s.edge} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M3 9h18M7 4l2.5 5L12 21M17 4l-2.5 5L12 21M9.5 9 12 4l2.5 5" fill="none" stroke={s.edge} strokeWidth="0.9" strokeLinejoin="round" opacity="0.7" />
      <path d="M7 4l2.5 5H3z" fill={s.light} opacity="0.85" />
    </svg>
  );
}

export function AwardBadge({ kind, children }: { kind: AwardKind; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${AWARD_STYLE[kind].badge}`}>
      <AwardIcon kind={kind} />{children}
    </span>
  );
}
