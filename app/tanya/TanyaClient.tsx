"use client";
import { useRef, useState } from "react";
import { Card, Empty, ScopeNote, PrintHeader } from "@/components/ui";
import { PrintButton, printSized } from "@/components/charts";
import { TanyaChart, type Carta } from "@/components/TanyaChart";
import { colLabel, cellText } from "@/lib/tanya/format";

type Jawapan = {
  jenis: "jawapan"; tajuk: string; penjelasan: string; sql: string; carta: Carta;
  columns: string[]; types: ("num" | "bool" | "text")[]; rows: unknown[][]; more: boolean; laporan: boolean;
};
type Laporan = { tajuk: string; ringkasan: string; dapatan: string[]; cadangan: string[]; nota: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ct = r.headers.get("content-type") ?? "";
  if (!r.ok) throw new Error(ct.includes("json") ? (await r.json()).error : "Ralat sambungan. Cuba lagi.");
  return r.json();
}

/** Save text as a file in the browser. */
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60) || "tanya_data";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The report as a Word document (HTML that Word opens), with the figures it was written from. */
function wordFile(l: Laporan, j: Jawapan, soalan: string) {
  const table = `<table border="1" cellpadding="4" style="border-collapse:collapse;font-size:10pt"><tr>${j.columns.map((c) => `<th style="background:#eef0f8">${esc(colLabel(c))}</th>`).join("")}</tr>${
    j.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(cellText(v))}</td>`).join("")}</tr>`).join("")}</table>`;
  const list = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(l.tajuk)}</title></head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt">
<p style="font-size:9pt;color:#555">KOLEJ MATRIKULASI KEDAH · KMK Academic Analytics</p>
<h1 style="font-size:16pt;color:#1b2266">${esc(l.tajuk)}</h1>
<p><i>Soalan: ${esc(soalan)}</i></p>
<h2 style="font-size:12pt">Ringkasan</h2><p>${esc(l.ringkasan)}</p>
<h2 style="font-size:12pt">Dapatan</h2>${list(l.dapatan)}
<h2 style="font-size:12pt">Cadangan</h2>${list(l.cadangan)}
${l.nota ? `<p style="font-size:9pt;color:#555">${esc(l.nota)}</p>` : ""}
<h2 style="font-size:12pt">Data</h2>${table}
<p style="font-size:8pt;color:#777">Laporan ini ditulis oleh AI (Tanya data, KAAS) daripada jumlah dan peratus di atas pada ${esc(new Date().toLocaleString("ms-MY", { timeZone: "Asia/Kuala_Lumpur" }))}. Semak angka sebelum digunakan.</p>
</body></html>`;
  return new Blob(["\ufeff", html], { type: "application/msword" });
}

export default function TanyaClient({ examples, limit }: { examples: string[]; limit: number }) {
  const [soalan, setSoalan] = useState("");
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState<"" | "soalan" | "excel" | "laporan">("");
  const [error, setError] = useState("");
  const [tidak, setTidak] = useState("");
  const [jawapan, setJawapan] = useState<Jawapan | null>(null);
  const [laporan, setLaporan] = useState<Laporan | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  async function ask(q = soalan) {
    const s = q.trim();
    if (s.length < 4 || busy) return;
    setSoalan(s); setBusy("soalan"); setError(""); setTidak(""); setJawapan(null); setLaporan(null); setAsked(s);
    try {
      const r = await post<Jawapan | { jenis: "tidak"; sebab: string }>("/api/tanya", { soalan: s });
      if (r.jenis === "tidak") setTidak(r.sebab); else setJawapan(r);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  async function excel() {
    if (!jawapan || busy) return;
    setBusy("excel"); setError("");
    try {
      const r = await fetch("/api/tanya/excel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sql: jawapan.sql, tajuk: jawapan.tajuk, soalan: asked }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({ error: "Muat turun gagal." }))).error);
      save(await r.blob(), `${slug(jawapan.tajuk)}.xlsx`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  async function report() {
    if (!jawapan || busy) return;
    setBusy("laporan"); setError("");
    try {
      const r = await post<{ laporan: Laporan }>("/api/tanya/laporan", { sql: jawapan.sql, tajuk: jawapan.tajuk, soalan: asked });
      setLaporan(r.laporan);
      setTimeout(() => document.getElementById("laporan")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  return (
    <div className="space-y-5">
      <Card className="no-print">
        <form onSubmit={(e) => { e.preventDefault(); ask(); }}>
          <label htmlFor="soalan" className="section-title">Soalan anda</label>
          <textarea id="soalan" ref={box} className="input mt-2 min-h-24 resize-y" maxLength={500} value={soalan} placeholder="Contoh: Berapa peratus pelajar SES 1|2 lulus SM dalam PSPM1, ikut kelas?"
            onChange={(e) => setSoalan(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ask(); } }} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn" disabled={!!busy || soalan.trim().length < 4}>{busy === "soalan" ? "Sedang mencari jawapan…" : "Tanya"}</button>
            <p className="hint">Jangan taip nama atau no. matrik pelajar dalam soalan. Had {limit} soalan dan laporan sehari.</p>
          </div>
        </form>
        <div className="mt-4">
          <p className="hint mb-2">Contoh soalan:</p>
          <div className="flex flex-wrap gap-1.5">
            {examples.map((x) => (
              <button key={x} type="button" disabled={!!busy} onClick={() => { setSoalan(x); ask(x); }}
                className="chip bg-navy-50 text-left text-navy-800 ring-1 ring-navy-100 hover:bg-navy-100 disabled:opacity-50">{x}</button>
            ))}
          </div>
        </div>
      </Card>

      {busy === "soalan" && (
        <div className="no-print space-y-3" aria-live="polite">
          <p className="text-sm text-muted">AI sedang menulis pertanyaan dan KAAS sedang menjalankannya. Biasanya 10 hingga 30 saat.</p>
          <div className="shimmer h-40 rounded-2xl" />
        </div>
      )}
      {error && <div role="alert" className="no-print rounded-xl border border-kred-600/30 bg-kred-50 px-4 py-3 text-sm text-kred-700">{error}</div>}
      {tidak && <Empty><p className="font-medium text-navy-900">Soalan ini tidak dapat dijawab.</p><p className="mt-1">{tidak}</p></Empty>}

      {jawapan && (
        <div className="tanya-jawapan space-y-5">
          <PrintHeader title={jawapan.tajuk} sub={`Soalan: ${asked}`} />
          <Card title={jawapan.tajuk} hint={jawapan.penjelasan}
            action={
              <div className="no-print flex flex-wrap justify-end gap-2">
                <button type="button" className="btn-ghost" onClick={excel} disabled={!!busy || !jawapan.rows.length}>{busy === "excel" ? "Menyediakan…" : "Muat turun Excel"}</button>
                <PrintButton ghost />
              </div>
            }>
            {!jawapan.rows.length ? <Empty>Tiada data yang sepadan dengan soalan ini.</Empty> : (
              <>
                <TanyaChart carta={jawapan.carta} columns={jawapan.columns} types={jawapan.types} rows={jawapan.rows} />
                <div className="mt-4 max-h-[32rem] overflow-auto rounded-xl border border-line print:max-h-none print:overflow-visible">
                  <table className="tbl print-compact">
                    <thead className="sticky top-0"><tr>{jawapan.columns.map((c, i) => <th key={i} className={jawapan.types[i] === "num" ? "num" : ""}>{colLabel(c)}</th>)}</tr></thead>
                    <tbody>
                      {jawapan.rows.map((r, i) => (
                        <tr key={i}>{r.map((v, k) => <td key={k} className={jawapan.types[k] === "num" ? "num" : ""}>{cellText(v)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint mt-2">{jawapan.rows.length} baris{jawapan.more ? ` (hanya ${jawapan.rows.length} baris pertama dipaparkan; muat turun Excel untuk semua)` : ""}.</p>
              </>
            )}
            <details className="no-print mt-3 text-xs text-muted">
              <summary className="cursor-pointer select-none">Lihat pertanyaan yang dijalankan (SQL)</summary>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-navy-50/60 p-3 font-mono text-[11px] text-navy-900">{jawapan.sql}</pre>
            </details>
          </Card>

          {jawapan.rows.length > 0 && !laporan && (
            <div className="no-print">
              {jawapan.laporan ? (
                <button type="button" className="btn" onClick={report} disabled={!!busy}>{busy === "laporan" ? "AI sedang menulis laporan…" : "Tulis laporan"}</button>
              ) : (
                <ScopeNote>Laporan AI hanya ditulis untuk jawapan berbentuk jumlah dan peratus (bukan senarai pelajar atau pensyarah) dan sehingga 200 baris. Tanya semula dalam bentuk jumlah, contohnya &quot;bilangan dan peratus … ikut kelas&quot;.</ScopeNote>
              )}
            </div>
          )}
        </div>
      )}

      {laporan && jawapan && (
        <section id="laporan" className="tanya-laporan card scroll-mt-16">
          <PrintHeader title={laporan.tajuk} sub={`Laporan Tanya data · Soalan: ${asked}`} />
          <div className="card-head mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="hint">Laporan</p>
              <h2 className="text-lg font-bold text-navy-900">{laporan.tajuk}</h2>
            </div>
            <div className="no-print flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" onClick={() => save(wordFile(laporan, jawapan, asked), `laporan_${slug(laporan.tajuk)}.doc`)}>Muat turun Word</button>
              <button type="button" className="btn-ghost" onClick={() => printSized("print-laporan")}>Simpan PDF</button>
            </div>
          </div>
          <div className="space-y-4 text-sm leading-relaxed text-ink">
            <p>{laporan.ringkasan}</p>
            <div><h3 className="font-semibold text-navy-900">Dapatan</h3><ul className="mt-1 list-disc space-y-1 pl-5">{laporan.dapatan.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            <div><h3 className="font-semibold text-navy-900">Cadangan</h3><ul className="mt-1 list-disc space-y-1 pl-5">{laporan.cadangan.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            {laporan.nota && <p className="text-xs text-muted">{laporan.nota}</p>}
            <p className="text-xs text-muted">Ditulis oleh AI daripada jumlah dan peratus dalam jadual di atas sahaja (tanpa nama atau no. matrik). Semak angka sebelum digunakan.</p>
          </div>
        </section>
      )}
    </div>
  );
}
