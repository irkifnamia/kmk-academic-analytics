// Signed session cookie (Web Crypto, works in proxy and Node).
export const USER_COOKIE = "kas_user";

const enc = new TextEncoder();

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Buffer.from(sig).toString("base64url");
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The token embeds a password "version" so changing the password ends other sessions. */
export async function signUser(id: number, pwVersion: string) {
  return `${id}.${pwVersion}.${await hmac(`user:${id}:${pwVersion}`)}`;
}

export async function readUserCookie(v: string | undefined): Promise<{ id: number; pwVersion: string } | null> {
  if (!v) return null;
  const [id, ver, sig] = v.split(".");
  if (!id || !ver || !sig) return null;
  return same(sig, await hmac(`user:${id}:${ver}`)) ? { id: Number(id), pwVersion: ver } : null;
}

/** Short fingerprint of the stored hash: changes whenever the password changes. */
export async function pwVersionOf(hash: string | null) {
  return (await hmac(`pw:${hash ?? ""}`)).slice(0, 10);
}

/** Admin "view as": which staff member the admin is previewing. Signed and tied to the admin's own id. */
export const VIEW_COOKIE = "kas_viewas";

export async function signViewAs(adminId: number, targetId: number) {
  return `${targetId}.${await hmac(`view:${adminId}:${targetId}`)}`;
}

export async function readViewAs(v: string | undefined, adminId: number): Promise<number | null> {
  if (!v) return null;
  const [id, sig] = v.split(".");
  if (!id || !sig) return null;
  return same(sig, await hmac(`view:${adminId}:${id}`)) ? Number(id) : null;
}
