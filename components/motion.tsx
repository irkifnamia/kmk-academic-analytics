"use client";
import { useEffect, useRef, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts a figure up from zero on first view, keeping its prefix, decimals and suffix ("77.2%", "+0.05", "2374"). */
export function CountUp({ value, ms = 1100 }: { value: string | number; ms?: number }) {
  const text = String(value);
  const m = text.match(/^(.*?)([+\-−]?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  const [shown, setShown] = useState(m ? text.replace(m[3], m[3].replace(/\d/g, "0")) : text);
  useEffect(() => {
    if (!m) { setShown(text); return; }
    const span = reduced() ? 450 : ms;
    const target = Number(m[3].replace(/,/g, "")); const dec = (m[3].split(".")[1] ?? "").length;
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / span); const e = 1 - Math.pow(1 - k, 3);
      setShown(`${m[1]}${m[2]}${(target * e).toFixed(dec)}${m[4]}`);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="tabular-nums">{shown}</span>;
}

/** Small progress ring in the logo yellow that sweeps to `pct` when the page opens. */
export function Ring({ pct, size = 44 }: { pct: number; size?: number }) {
  const r = (size - 6) / 2, len = 2 * Math.PI * r;
  const ref = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const off = len * (1 - Math.max(0, Math.min(100, pct)) / 100);
    const t = reduced() ? ".5s ease-out" : "1.2s cubic-bezier(.2,.8,.2,1)";
    c.style.transition = "none"; c.style.strokeDashoffset = String(len);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.style.transition = `stroke-dashoffset ${t}`; c.style.strokeDashoffset = String(off);
    }));
  }, [pct, len]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e6e8f6" strokeWidth="5" />
      <circle ref={ref} cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f5c400" strokeWidth="5" strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len} />
    </svg>
  );
}
