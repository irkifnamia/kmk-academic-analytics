"use client";
/** Session dropdown that reloads the page as soon as it changes (semester resets; sistem kept). */
export default function SessionPick({ sessions, value, sys }: { sessions: string[]; value: string; sys?: string }) {
  return (
    <>
      <label className="sr-only" htmlFor="session-pick">Sesi</label>
      <select id="session-pick" name="session" defaultValue={value} aria-label="Sesi"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="input w-full rounded-xl py-2 text-sm font-medium sm:w-auto">
        {sessions.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {sys && <input type="hidden" name="sys" value={sys} />}
      <noscript><button className="btn-ghost ml-2">Papar</button></noscript>
    </>
  );
}
