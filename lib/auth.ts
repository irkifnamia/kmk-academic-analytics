// Cookie signing with Web Crypto so it works in both the proxy and Node.
export const GATE_COOKIE = "kas_gate";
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

/** Gate token changes whenever ACCESS_CODE changes, so rotating the code logs everyone out. */
export async function gateToken() {
  return hmac(`gate:${process.env.ACCESS_CODE ?? ""}`);
}

export async function checkGate(v: string | undefined) {
  return !!v && same(v, await gateToken());
}

export async function signUser(id: number) {
  return `${id}.${await hmac(`user:${id}`)}`;
}

export async function readUserId(v: string | undefined): Promise<number | null> {
  if (!v) return null;
  const [id, sig] = v.split(".");
  if (!id || !sig) return null;
  return same(sig, await hmac(`user:${id}`)) ? Number(id) : null;
}
