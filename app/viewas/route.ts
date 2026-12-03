import { NextResponse, type NextRequest } from "next/server";
import { VIEW_COOKIE, signViewAs } from "@/lib/auth";
import { realUser } from "@/lib/session";
import { q } from "@/lib/db";

/** Admin only: start previewing the site as another staff member (POST from the Pengguna page). */
export async function POST(req: NextRequest) {
  const admin = await realUser();
  if (admin?.role !== "admin") return NextResponse.redirect(new URL("/", req.url), 303);
  const id = Number((await req.formData()).get("id"));
  const [t] = await q<{ id: number; role: string; code: string }>(`select id, role, code from staff where id = $1 and active`, [id]);
  if (!t || t.id === admin.id) return NextResponse.redirect(new URL("/admin/users", req.url), 303);
  const res = NextResponse.redirect(new URL(t.role === "lecturer" ? "/" : "/lecturers", req.url), 303);
  res.cookies.delete("kas_mode");
  res.cookies.set(VIEW_COOKIE, await signViewAs(admin.id, t.id), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 4 });
  return res;
}
