"use client";
import { useEffect } from "react";
/** Opens the browser's print / save-as-PDF dialog once the page has drawn. */
export default function AutoPrint() {
  useEffect(() => { const t = setTimeout(() => window.print(), 400); return () => clearTimeout(t); }, []);
  return null;
}
