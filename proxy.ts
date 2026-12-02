import { NextResponse, type NextRequest } from "next/server";
import { USER_COOKIE, readUserCookie } from "./lib/auth";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login")) return NextResponse.next();
  if (!(await readUserCookie(req.cookies.get(USER_COOKIE)?.value))) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|kmk-logo.png).*)"],
};
