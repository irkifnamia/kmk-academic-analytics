"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Res = { summary?: Record<string, string | number>; warnings?: string[]; error?: string; committed?: boolean };

export default function DatasetCard({
  dataset, title, help, session, perSession, hasTemplate, children,
}: {
  dataset: string; title: string; help: string; session: string; perSession: boolean; hasTemplate: boolean;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);

  async function send(mode: "preview" | "commit") {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file); fd.set("dataset", dataset); fd.set("mode", mode); fd.set("session", session);
    try {
      const r = await fetch("/api/import", { method: "POST", body: fd });
      setRes(await r.json());
      if (mode === "commit") router.refresh();
    } catch (e) {
      setRes({ error: String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-1 text-xs text-slate-500">{help}</p>
        </div>
        {hasTemplate && (
          <a href={`/api/template/${dataset}`} className="btn-ghost whitespace-nowrap text-xs">⬇ Templat</a>
        )}
      </div>
      {perSession && <p className="text-xs text-slate-400">Untuk sesi <b>{session || "—"}</b></p>}
      <input
        type="file" accept=".xlsx"
        onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-2 file:text-brand"
      />
      <div className="flex gap-2">
        <button className="btn-ghost" disabled={!file || busy} onClick={() => send("preview")}>
          {busy ? "Memproses…" : "Pratonton"}
        </button>
        {res && !res.error && !res.committed && (
          <button className="btn" disabled={busy} onClick={() => send("commit")}>Sahkan & simpan</button>
        )}
      </div>
      {children}
      {res && (
        <div className={`rounded-lg p-3 text-sm ${res.error ? "bg-red-50 text-red-700" : res.committed ? "bg-green-50" : "bg-slate-50"}`}>
          {res.error ? res.error : (
            <>
              <p className="font-medium">{res.committed ? "✓ Disimpan" : "Pratonton — semak sebelum simpan"}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {Object.entries(res.summary ?? {}).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-slate-500">{k.replace(/_/g, " ")}</dt><dd className="font-medium">{String(v)}</dd>
                  </div>
                ))}
              </dl>
              {!!res.warnings?.length && (
                <ul className="mt-2 list-disc pl-5 text-amber-700">
                  {res.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
