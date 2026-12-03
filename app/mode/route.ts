import { NextResponse, type NextRequest } from "next/server";
import { MODE_COOKIE } from "@/lib/session";

/** Ketua Jabatan / Ketua Unit: switch which role the site is shown in. Checked against the real role on every request. */
export async function POST(req: NextRequest) {
  const mode = String((await req.formData()).get("mode") ?? "");
  const res = NextResponse.redirect(new URL(mode === "lecturer" ? "/lecturers" : "/", req.url), 303);
  if (!mode || mode === "self") res.cookies.delete(MODE_COOKIE);
  else res.cookies.set(MODE_COOKIE, mode, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
