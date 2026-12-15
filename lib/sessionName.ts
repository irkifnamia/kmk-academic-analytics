/**
 * Session names. A real session is "2026/2027". The demo data lives in one session named "(demo)".
 * Demo and real sessions are separate sessions with separate data. The demo session is for reference and only
 * admin sees it: nothing is uploaded into it, and it is left out of every other user's session lists.
 */
export const DEMO_SESSION = "(demo)";
export const isDemo = (s: string) => s.endsWith("(demo)");
/** A real session name, as typed for "+ Sesi baharu" and as uploads require. */
export const isRealSession = (s: string) => /^\d{4}\/\d{4}$/.test(s);
/** For file names and certificate numbers: "2026-2027" or "demo". */
export const sessionSlug = (s: string) => {
  const base = s.replace(/\s*\(demo\)$/, "").replace("/", "-");
  return isDemo(s) ? (base ? base + "-demo" : "demo") : base;
};
/** SQL order for session lists: real sessions first, newest first, then the demo session. */
export const SESSION_ORDER = `code like '%(demo)', code desc`;
/** SQL condition that leaves the demo session out (for users other than admin). */
export const NOT_DEMO = `code not like '%(demo)'`;
