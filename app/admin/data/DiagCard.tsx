"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Res = { summary?: Record<string, string | number>; warnings?: string[]; error?: string; committed?: boolean };

/** Diagnostic upload: choose semester and test, download a pre-filled template, preview, then save. */
export default function DiagCard({ session, scope, status }: {
  session: string; scope: string; status: Record<string, number>;
}) {
  const router = useRouter();
  const [term, setTerm] = useState("1");
  const [test, setTest] = useState("1");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);

  async function send(mode: "preview" | "commit") {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file); fd.set("mode", mode); fd.set("session", session); fd.set("term", term); fd.set("test", test);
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
    <div className="grid rounded-xl border border-line bg-white p-1 text-sm" style={{ gridTemplateColumns: `repeat(${opts.length}, minmax(0, 1fr))` }}>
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
          Markah (%) Diagnostik 1, 2 dan 3 bagi setiap semester. {scope} Muat naik semula menggantikan markah pelajar yang ada dalam fail sahaja.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {pick(term, setTerm, [["1", "Sem I / III"], ["2", "Sem II / IV"]])}
        {pick(test, setTest, [["1", "Diagnostik 1"], ["2", "Diagnostik 2"], ["3", "Diagnostik 3"]])}
      </div>
      <p className="text-xs text-muted">
        Sesi <b>{session}</b> · markah tersimpan untuk pilihan ini: <b>{status[`${term}-${test}`] ?? 0}</b>
      </p>
      <a href={`/api/diagnostic/template?session=${encodeURIComponent(session)}&term=${term}&test=${test}`} className="btn-ghost w-full justify-center sm:w-auto">
        ⬇ Templat berisi nama pelajar anda
      </a>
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
