"use client";

import { useEffect, useState } from "react";

export type RankPanel = { id: string; label: string; hint?: React.ReactNode; content: React.ReactNode };

/**
 * Panels behind tabs. On screen one shows at a time; the PDF prints them all.
 * Inactive panels are collapsed (not display:none) so charts inside keep their width and draw correctly when shown.
 */
export default function RankTabs({ panels, initial, printPrefix = "Kedudukan", cols = 6, nonce, label = "Pilih jadual kedudukan" }: { panels: RankPanel[]; initial: string; printPrefix?: string; cols?: 2 | 3 | 6 | "wrap"; nonce?: string; label?: string }) {
  const [active, setActive] = useState(initial);
  // A link that picks a tab (e.g. a combination → Semua pelajar) changes `initial`; follow it
  useEffect(() => setActive(initial), [initial, nonce]);
  return (
    <>
      <div role="tablist" aria-label={label} className={`no-print mb-4 grid gap-1.5 ${cols === "wrap" ? "grid-cols-2 sm:flex sm:flex-wrap" : cols === 2 ? "grid-cols-2 sm:max-w-md" : cols === 3 ? "grid-cols-3 sm:max-w-lg" : "grid-cols-3 lg:grid-cols-6"}`}>
        {panels.map((p) => {
          const on = p.id === active;
          return (
            <button key={p.id} type="button" role="tab" id={`tab-${p.id}`} aria-selected={on} aria-controls={`panel-${p.id}`}
              onClick={() => setActive(p.id)}
              className={`rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm ${on
                ? "bg-navy-900 text-white shadow-sm"
                : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>
              {p.label}
            </button>
          );
        })}
      </div>
      {panels.map((p) => (
        <div key={p.id} role="tabpanel" id={`panel-${p.id}`} aria-labelledby={`tab-${p.id}`}
          aria-hidden={p.id !== active || undefined}
          className={`${p.id === active ? "" : "invisible h-0 overflow-hidden"} print:visible print:mt-6 print:block print:h-auto print:overflow-visible`}>
          <h3 className="hidden text-base font-semibold text-navy-900 print:block">{printPrefix ? `${printPrefix} ${p.label.toLowerCase()}` : p.label}</h3>
          {p.hint && <p className="hint mb-3">{p.hint}</p>}
          {p.content}
        </div>
      ))}
    </>
  );
}
