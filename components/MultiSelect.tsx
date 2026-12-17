"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type Opt = { value: string; label: string };

/**
 * Dropdown with tick boxes: choose one, several or all, or clear. The choices go to the form as one
 * comma-joined value under `name`. Nothing ticked (or everything ticked) means no filter.
 * In an auto-applying filter row the form is sent when the list closes; with auto={false} it waits for the form's own button.
 */
export default function MultiSelect({ name, options, value, all, label, auto = true, className = "" }:
  { name: string; options: Opt[]; value: string; all: string; label: string; auto?: boolean; className?: string }) {
  const initial = value.split(",").filter((v) => options.some((o) => o.value === v));
  const [sel, setSel] = useState<string[]>(initial);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const selRef = useRef(sel); selRef.current = sel;
  const sent = useRef(initial.length === options.length ? "" : initial.join(","));

  const encode = (s: string[]) => (s.length === options.length ? "" : options.filter((o) => s.includes(o.value)).map((o) => o.value).join(","));
  const close = () => {
    setOpen(false);
    const v = encode(selRef.current);
    if (input.current) input.current.value = v;   // also set now: the redraw with the new value comes after this submit
    if (auto && v !== sent.current) { sent.current = v; input.current?.form?.requestSubmit(); }
  };
  const closeRef = useRef(close); closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) closeRef.current();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    // Scrolling or a resize (a phone's address bar sliding away counts as one) must not close the list:
    // it follows its button instead, and closes only once the button has left the screen
    const follow = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
      const r = btn.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) return closeRef.current();
      setPos((p) => (p ? { ...p, top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - p.width - 8)) } : p));
    };
    document.addEventListener("mousedown", outside); document.addEventListener("touchstart", outside);
    document.addEventListener("keydown", key); window.addEventListener("scroll", follow, true); window.addEventListener("resize", follow);
    return () => {
      document.removeEventListener("mousedown", outside); document.removeEventListener("touchstart", outside);
      document.removeEventListener("keydown", key); window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow);
    };
  }, [open]);


  const toggle = () => {
    if (open) return close();
    const r = btn.current!.getBoundingClientRect();
    const width = Math.max(r.width, 224);
    setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), width });
    setOpen(true);
  };
  const none = sel.length === 0 || sel.length === options.length;
  const text = none ? all : sel.length === 1 ? options.find((o) => o.value === sel[0])?.label ?? all : `${label}: ${sel.length} dipilih`;

  return (
    <span className={`relative shrink-0 ${className}`} onChange={(e) => e.stopPropagation()}>
      {/* Controlled: an uncontrolled hidden input is reset to its first value by React on every redraw, which lost the ticks */}
      <input ref={input} type="hidden" name={name} value={encode(sel)} readOnly />
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        className={`input flex w-full items-center justify-between gap-2 text-left ${none ? "" : "!border-navy-600 font-medium text-navy-900"}`}>
        <span className="truncate">{text}</span>
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted" fill="currentColor" aria-hidden><path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>
      </button>
      {/* Drawn on top of the page (portal): on phones the filter row scrolls sideways and clips anything inside it */}
      {open && pos && createPortal(
        <div ref={panel} role="listbox" aria-multiselectable style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
          className="z-50 rounded-xl border border-line bg-white p-2 text-sm shadow-lg">
          <div className="mb-1 flex items-center justify-between gap-2 border-b border-line px-1 pb-1.5">
            <button type="button" className="font-medium text-navy-700 hover:underline" onClick={() => setSel(options.map((o) => o.value))}>Pilih semua</button>
            <button type="button" className="font-medium text-navy-700 hover:underline" onClick={() => setSel([])}>Kosongkan</button>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {options.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-paper">
                <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={sel.includes(o.value)}
                  onChange={(e) => setSel((s) => (e.target.checked ? [...s, o.value] : s.filter((x) => x !== o.value)))} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          <div className="mt-1 border-t border-line pt-1.5 text-right">
            <button type="button" className="btn !min-h-8 py-1 text-xs" onClick={close}>{auto ? "Guna" : "Siap"}</button>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
