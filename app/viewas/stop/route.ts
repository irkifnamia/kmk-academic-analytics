import { NextResponse, type NextRequest } from "next/server";
import { VIEW_COOKIE } from "@/lib/auth";

/** Leave "view as" and return to the admin's own view. */
export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/admin/users", req.url), 303);
  res.cookies.delete(VIEW_COOKIE);
  res.cookies.delete("kas_mode");
  return res;
}
