"use client";

import { useEffect, useState } from "react";

export type RankPanel = { id: string; label: string; hint?: React.ReactNode; content: React.ReactNode };

/** Six ranking tables behind tabs. On screen one table shows at a time; the PDF prints them all. */
export default function RankTabs({ panels, initial, printPrefix = "Kedudukan", cols = 6, nonce }: { panels: RankPanel[]; initial: string; printPrefix?: string; cols?: 2 | 6; nonce?: string }) {
  const [active, setActive] = useState(initial);
  // A link that picks a tab (e.g. a combination → Semua pelajar) changes `initial`; follow it
  useEffect(() => setActive(initial), [initial, nonce]);
  return (
    <>
      <div role="tablist" aria-label="Pilih jadual kedudukan" className={`no-print mb-4 grid gap-1.5 ${cols === 2 ? "grid-cols-2 sm:max-w-md" : "grid-cols-3 lg:grid-cols-6"}`}>
        {panels.map((p) => {
          const on = p.id === active;
          return (
            <button key={p.id} type="button" role="tab" id={`tab-${p.id}`} aria-selected={on} aria-controls={`panel-${p.id}`}
              onClick={() => setActive(p.id)}
              className={`rounded-lg px-2 py-2 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm ${on
                ? "bg-navy-900 text-white shadow-sm"
                : "bg-white text-navy-800 ring-1 ring-line hover:bg-navy-50"}`}>
              {p.label}
            </button>
          );
        })}
      </div>
      {panels.map((p) => (
        <div key={p.id} role="tabpanel" id={`panel-${p.id}`} aria-labelledby={`tab-${p.id}`}
          className={`${p.id === active ? "" : "hidden"} print:mt-6 print:block`}>
          <h3 className="hidden text-base font-semibold text-navy-900 print:block">{printPrefix ? `${printPrefix} ${p.label.toLowerCase()}` : p.label}</h3>
          {p.hint && <p className="hint mb-3">{p.hint}</p>}
          {p.content}
        </div>
      ))}
    </>
  );
}
