"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { findSheet } from "@/lib/xlsxLite";

// Header spellings, same as the server (lib/diagnostic/upload.ts)
const MATRIC = ["NO MATRIK", "NO. MATRIK", "MATRIK", "MATRIC", "MATRIC ID", "NO MATRIC"];
const SUBJECT = ["KOD SUBJEK", "SUBJEK", "KOD KURSUS", "SUBJECT"];
const MARKISH = /^(MARKAH|MARK|PERATUS|%|D[123]$|DIAGNOS(TIK|TIC) [123]|ULTIMATE SPARK)/;
const up = (x: string) => x.toUpperCase().replace(/\s+/g, " ").trim();
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * A big workbook (e.g. a progress file with many sheets) is read here in the browser: only the sheet with
 * NO MATRIK, SUBJEK and mark columns, and only those columns and rows with a mark, go to the server as CSV.
 */
async function shrink(file: File): Promise<File> {
  if (!/\.xlsx$/i.test(file.name) || file.size < 3_000_000) return file;
  const wanted = (h: string[]) => { const u = h.map(up); return u.some((x) => MATRIC.includes(x)) && u.some((x) => SUBJECT.includes(x)) && u.some((x) => MARKISH.test(x)); };
  const found = await findSheet(file, wanted, /ALL.?MARKS|MARKAH|DIAG/i);
  if (!found) throw new Error("Tiada helaian dengan lajur NO MATRIK, SUBJEK dan markah dalam fail ini.");
  const h = found.grid.findIndex(wanted);
  const head = found.grid[h].map(up);
  const keepCols = head.map((x, i) => (MATRIC.includes(x) || SUBJECT.includes(x) || MARKISH.test(x) ? i : -1)).filter((i) => i >= 0);
  const marks = keepCols.filter((i) => MARKISH.test(head[i]));
  const lines = [keepCols.map((i) => csvCell(found.grid[h][i])).join(",")];
  for (const row of found.grid.slice(h + 1)) if (marks.some((i) => row[i])) lines.push(keepCols.map((i) => csvCell(row[i] ?? "")).join(","));
  return new File([lines.join("\n")], file.name.replace(/\.xlsx$/i, `_${found.sheet}.csv`), { type: "text/csv" });
}

type Res = { summary?: Record<string, string | number>; warnings?: string[]; error?: string; committed?: boolean };

/** Diagnostic upload: choose semester and test, download a pre-filled template, preview, then save. */
export default function DiagCard({ session, scope, status }: {
  session: string; scope: string; status: Record<string, number>;
}) {
  const router = useRouter();
  // Opens on Sem II / IV, the current semester, so a lecturer who forgets to switch can't replace Sem I / III marks by mistake
  const [term, setTerm] = useState("2");
  const [test, setTest] = useState("1");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);

  async function send(mode: "preview" | "commit") {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    try { fd.set("file", await shrink(file)); } catch (e) { setRes({ error: (e as Error).message }); setBusy(false); return; }
    fd.set("mode", mode); fd.set("session", session); fd.set("term", term); fd.set("test", test);
    try {
      const r = await fetch("/api/diagnostic", { method: "POST", body: fd });
      setRes(await r.json());
      if (mode === "commit") router.refresh();
    } catch (e) {
      setRes({ error: String(e) });
    } finally {
      setBusy(false);
    }
  }
  const pick = (v: string, set: (x: string) => void, opts: [string, string][]) => (
    <div className="grid rounded-xl border border-line bg-white p-1 text-sm" style={{ gridTemplateColumns: opts.map(([, l]) => `minmax(max-content, ${l.length > 4 ? 2 : 1}fr)`).join(" ") }}>
      {opts.map(([k, l]) => (
        <button key={k} type="button" onClick={() => { set(k); setRes(null); }}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 font-medium ${v === k ? "bg-navy-900 text-white" : "text-muted"}`}>{l}</button>
      ))}
    </div>
  );

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="font-semibold text-navy-900">Diagnostik</h2>
        <p className="mt-1 text-xs text-muted">
          Markah (%) Diagnostik 1, 2 dan 3 (D3 = Ultimate Spark) bagi setiap semester. {scope} Muat naik semula menggantikan markah pelajar yang ada dalam fail sahaja. Kad ini dibuka pada Sem II / IV (semester semasa); pilih Sem I / III hanya untuk membetulkan markah semester lepas.
        </p>
      </div>
      <div className="grid gap-2 lg:grid-cols-[2fr_3fr]">
        {pick(term, setTerm, [["1", "Sem I / III"], ["2", "Sem II / IV"]])}
        {pick(test, setTest, [["1", "D1"], ["2", "D2"], ["3", "D3"], ["0", "D1 + D2 + D3"]])}
      </div>
      <p className="text-xs text-muted">
        Sesi <b>{session}</b> · markah tersimpan: {test === "0"
          ? [1, 2, 3].map((k, i) => <span key={k}>{i > 0 && " · "}D{k} <b>{status[`${term}-${k}`] ?? 0}</b></span>)
          : <b>{status[`${term}-${test}`] ?? 0}</b>}
      </p>
      {test === "0" ? (
        <p className="rounded-lg bg-paper p-3 text-xs text-muted">
          Fail gabungan: satu baris bagi setiap pelajar × subjek, dengan lajur <b>NO MATRIK</b>, <b>SUBJEK</b> dan lajur
          <b> DIAGNOSTIK 1</b>, <b>DIAGNOSTIK 2</b>, <b>DIAGNOSTIK 3</b> (atau <b>ULTIMATE SPARK</b>). Fail kemajuan yang besar boleh dimuat naik terus:
          helaian markah dibaca dalam pelayar. TH, MC, KELUAR, PINDAH dan ralat formula diabaikan dan dikira dalam pratonton.
        </p>
      ) : (
        <a href={`/api/diagnostic/template?session=${encodeURIComponent(session)}&term=${term}&test=${test}`} className="btn-ghost w-full justify-center sm:w-auto">
          ⬇ Templat berisi nama pelajar anda
        </a>
      )}
      <input type="file" accept=".xlsx,.csv"
        onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-navy-50 file:px-3 file:py-2 file:text-navy-800" />
      <div className="flex gap-2">
        <button className="btn-ghost" disabled={!file || busy} onClick={() => send("preview")}>{busy ? "Memproses…" : "Pratonton"}</button>
        {res && !res.error && !res.committed && (
          <button className="btn" disabled={busy || !Number(res.summary?.["Akan disimpan"])} onClick={() => send("commit")}>Sahkan & simpan</button>
        )}
      </div>
      {res && (
        <div className={`rounded-lg p-3 text-sm ${res.error ? "bg-kred-50 text-kred-700" : res.committed ? "bg-green-50" : "bg-paper"}`}>
          {res.error ? res.error : (
            <>
              <p className="font-medium">{res.committed ? "✓ Disimpan" : "Pratonton — semak sebelum simpan"}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {Object.entries(res.summary ?? {}).map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-medium">{String(v)}</dd></div>
                ))}
              </dl>
              {!!res.warnings?.length && <ul className="mt-2 list-disc pl-5 text-amber-700">{res.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
