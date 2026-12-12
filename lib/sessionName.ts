/**
 * Session names. A real session is "2026/2027"; a session of demo data ends in " (demo)", e.g. "2026/2027 (demo)".
 * Demo and real sessions of the same years are separate sessions with separate data. Demo sessions are for reference:
 * nothing is uploaded into them (PSPM files name the real session, so they could not match anyway).
 */
export const DEMO_SUFFIX = " (demo)";
export const isDemo = (s: string) => s.endsWith(DEMO_SUFFIX);
/** A real session name, as typed for "+ Sesi baharu" and as uploads require. */
export const isRealSession = (s: string) => /^\d{4}\/\d{4}$/.test(s);
/** For file names and certificate numbers: "2026-2027" or "2026-2027-demo". */
export const sessionSlug = (s: string) => s.replace(DEMO_SUFFIX, "-demo").replace("/", "-");
/** SQL order for session lists: real sessions first, newest first, then demo sessions. */
export const SESSION_ORDER = `code like '% (demo)', code desc`;
