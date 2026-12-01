"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Preview = Record<string, unknown> & { warnings?: string[]; error?: string; committed?: boolean };

const LABELS: Record<string, string> = {
  session: "Sesi", students: "Pelajar", results: "Gred PSPM", profiles: "Profil pelajar",
  tov: "Gred TOV", lecturers: "Pensyarah", teaching: "Pensyarah × kelas", classes: "Kelas",
  benchmarks: "Penanda aras BMKPM",
};

export default function ImportForm({
  kind, title, help, needsSession,
}: { kind: "pspm" | "master"; title: string; help: string; needsSession?: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [session, setSession] = useState("2025/2026");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Preview | null>(null);

  async function send(mode: "preview" | "commit") {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file); fd.set("kind", kind); fd.set("mode", mode); fd.set("session", session);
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

  const sheets = (res?.sheets as { sheet: string; aliran: string; semester: number; students: number }[]) ?? [];

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-xs text-slate-500">{help}</p>
      </div>
      <input
        type="file" accept=".xlsx"
        onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-2 file:text-brand"
      />
      {needsSession && (
        <label className="block text-sm">
          Sesi
          <input className="input mt-1" value={session} onChange={(e) => setSession(e.target.value)} />
        </label>
      )}
      <div className="flex gap-2">
        <button className="btn-ghost" disabled={!file || busy} onClick={() => send("preview")}>
          {busy ? "Memproses…" : "Pratonton"}
        </button>
        {res && !res.error && !res.committed && (
          <button className="btn" disabled={busy} onClick={() => send("commit")}>Sahkan & simpan</button>
        )}
      </div>

      {res && (
        <div className={`rounded-lg p-3 text-sm ${res.error ? "bg-red-50 text-red-700" : res.committed ? "bg-green-50" : "bg-slate-50"}`}>
          {res.error ? res.error : (
            <>
              <p className="font-medium">{res.committed ? "✓ Disimpan" : "Pratonton"}</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                {Object.entries(LABELS).filter(([k]) => res[k] !== undefined).map(([k, l]) => (
                  <div key={k} className="contents">
                    <dt className="text-slate-500">{l}</dt><dd className="font-medium">{String(res[k])}</dd>
                  </div>
                ))}
              </dl>
              {sheets.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">
                  {sheets.map((s) => `${s.aliran} Sem ${s.semester}: ${s.students}`).join(" · ")}
                </p>
              )}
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
