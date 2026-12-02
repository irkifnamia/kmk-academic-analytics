"use client";
import { useState, useRef, useEffect } from "react";

type Msg = { role: "user" | "assistant"; content: string; tools?: string[]; error?: boolean };

const EXAMPLES = [
  "Subjek mana paling rendah NG berbanding BMKPM untuk PSPM Sem I?",
  "Senaraikan 5 pensyarah Matematik dengan beza tertinggi Sem II.",
  "Kelas SM mana paling ramai pelajar tidak capai ETR?",
  "Berapa pelajar M001 perlu perhatian, dan subjek apa yang lemah?",
  "Soalan mana dalam Ujian 1 SM015 perlu disemak?",
];

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs, busy]);

  async function ask(text: string) {
    if (!text.trim() || busy) return;
    const next = [...msgs, { role: "user" as const, content: text.trim() }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const r = await fetch("/api/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) }),
      });
      const d = await r.json();
      setMsgs([...next, d.error ? { role: "assistant", content: d.error, error: true } : { role: "assistant", content: d.text, tools: d.tools }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: String(e), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card flex h-[70vh] flex-col p-0">
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {!msgs.length && (
          <div className="space-y-2">
            <p className="text-sm text-slate-500">Tanya tentang data sesi semasa. Contoh:</p>
            {EXAMPLES.map((e) => (
              <button key={e} onClick={() => ask(e)} className="block rounded-lg bg-brand-soft px-3 py-2 text-left text-sm text-brand hover:opacity-80">{e}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-4 py-2 text-sm ${
              m.role === "user" ? "bg-brand text-white" : m.error ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-800"}`}>
              {m.content}
              {!!m.tools?.length && <p className="mt-1 text-[10px] text-slate-400">data: {m.tools.join(", ")}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-slate-400">Sedang menganalisis…</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex gap-2 border-t border-slate-200 p-3">
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Tulis soalan anda…" className="input" disabled={busy} />
        <button className="btn" disabled={busy || !input.trim()}>Tanya</button>
      </form>
    </div>
  );
}
