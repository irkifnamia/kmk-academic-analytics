import { NextResponse, type NextRequest } from "next/server";
import { USER_COOKIE } from "@/lib/auth";

export function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.delete(USER_COOKIE);
  return res;
}
