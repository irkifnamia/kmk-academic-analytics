"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Choose one or more lecturers by code. The search box matches the code or the full name; the chips show codes only
 * (the full name is in the tooltip). "Papar" applies the choice by sending `codes` in the `param` URL parameter.
 */
export default function LecturerPicker({ people, value, base, param = "code" }:
  { people: { code: string; name: string }[]; value: string[]; base: string; param?: string }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>(value);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? people.filter((p) => p.code.toLowerCase().includes(t) || p.name.toLowerCase().includes(t)) : people;
  }, [q, people]);
  const changed = sel.slice().sort().join(",") !== value.slice().sort().join(",");
  const go = (codes: string[]) => {
    const u = new URL(base, window.location.origin);
    if (codes.length) u.searchParams.set(param, codes.join(",")); else u.searchParams.delete(param);
    router.push(`${u.pathname}${u.search}`);
  };
  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs ${on ? "border-navy-900 bg-navy-900 text-white" : "border-line hover:bg-navy-50"}`;

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kod atau nama penuh" aria-label="Cari pensyarah"
          className="input w-full sm:w-72" />
        <button type="button" onClick={() => go(sel)} disabled={!changed}
          className="rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Papar{sel.length ? ` (${sel.length})` : " semua"}</button>
        {sel.length > 0 && <button type="button" onClick={() => { setSel([]); if (value.length) go([]); }} className="text-xs font-medium text-navy-700 underline">Kosongkan</button>}
        {q && shown.length > 0 && (
          <button type="button" onClick={() => setSel((s) => [...new Set([...s, ...shown.map((p) => p.code)])])} className="text-xs font-medium text-navy-700 underline">Pilih semua hasil carian ({shown.length})</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => setSel([])} className={chip(sel.length === 0)}>Semua</button>
        {shown.map((p) => (
          <button key={p.code} type="button" title={p.name} aria-pressed={sel.includes(p.code)} onClick={() => toggle(p.code)} className={chip(sel.includes(p.code))}>{p.code}</button>
        ))}
        {!shown.length && <span className="px-1 py-1 text-xs text-muted">Tiada pensyarah sepadan dengan “{q}”.</span>}
      </div>
    </div>
  );
}
