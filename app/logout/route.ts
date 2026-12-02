import { NextResponse, type NextRequest } from "next/server";
import { USER_COOKIE, VIEW_COOKIE } from "@/lib/auth";

export function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.delete(USER_COOKIE);
  res.cookies.delete(VIEW_COOKIE);
  return res;
}
