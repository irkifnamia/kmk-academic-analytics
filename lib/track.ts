import "server-only";
import { headers } from "next/headers";
import { q } from "./db";
import { realUser, currentUser } from "./session";

export type Kind = "login" | "view" | "download" | "upload";

/** Page name for an address: the same name the menu uses. */
export function pageName(path: string): string {
  const p = path.split("?")[0].replace(/\/+$/, "") || "/";
  const rules: [RegExp, string][] = [
    [/^\/$/, "Ringkasan"], [/^\/tov$/, "TOV"], [/^\/exam$/, "PSPM"],
    [/^\/unit\/cetak$/, "Cetak unit"], [/^\/unit$/, "Unit"],
    [/^\/lecturers\/[^/]+\/slip$/, "Slip pensyarah"], [/^\/lecturers\/[^/]+$/, "Profil pensyarah"], [/^\/lecturers$/, "Pensyarah"],
    [/^\/students\/list$/, "Senarai pelajar"], [/^\/students\/[^/]+$/, "Profil pelajar"], [/^\/students$/, "Pelajar"],
    [/^\/diagnostic$/, "Diagnostik"], [/^\/trends$/, "Trend"], [/^\/tanya$/, "Tanya data"],
    [/^\/xpro\/slip$/, "XPRO: slip"], [/^\/xpro$/, "XPRO"],
    [/^\/sijil\/senarai$/, "Sijil: senarai penerima"], [/^\/sijil$/, "Sijil"],
    [/^\/kecemerlangan\/cetak$/, "Kecemerlangan: cetak"], [/^\/kecemerlangan$/, "Kecemerlangan"],
    [/^\/guide$/, "Panduan"], [/^\/password$/, "Tukar kata laluan"],
    [/^\/admin\/data$/, "Data"], [/^\/admin\/users$/, "Pengguna"], [/^\/admin\/penggunaan$/, "Penggunaan"],
  ];
  return rules.find(([r]) => r.test(p))?.[1] ?? p;
}

export function deviceOf(ua: string | null): string {
  const s = ua ?? "";
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(s)) return "tablet";
  if (/Mobi|iPhone|Android/i.test(s)) return "telefon";
  return "komputer";
}

/** Record one event. Never throws: a failed log must not break the page. */
export async function logEvent(staffId: number, kind: Kind, page: string, path: string | null, role: string | null) {
  try {
    const device = deviceOf((await headers()).get("user-agent"));
    // A page reloaded within 30 seconds counts once
    await q(
      `insert into access_log (staff_id, kind, page, path, role, device)
       select $1, $2, $3, $4, $5, $6
       where $2 <> 'view' or not exists (
         select 1 from access_log where staff_id = $1 and kind = 'view' and path is not distinct from $4 and at > now() - interval '30 seconds')`,
      [staffId, kind, page.slice(0, 120), path?.slice(0, 300) ?? null, role, device]);
  } catch { /* ignore */ }
}

/** Log for the person signed in. An admin previewing someone else ("view as") is not counted. */
export async function logForCurrent(kind: Kind, page: string, path: string | null) {
  try {
    const [real, cur] = await Promise.all([realUser(), currentUser()]);
    if (!real || !cur || cur.viewedBy) return;
    await logEvent(real.id, kind, page, path, cur.role);
  } catch { /* ignore */ }
}
