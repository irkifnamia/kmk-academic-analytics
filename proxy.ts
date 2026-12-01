import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, USER_COOKIE, checkGate, readUserId } from "./lib/auth";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/gate")) return NextResponse.next();

  if (!(await checkGate(req.cookies.get(GATE_COOKIE)?.value))) {
    return NextResponse.redirect(new URL("/gate", req.url));
  }
  if (pathname.startsWith("/login")) return NextResponse.next();

  if ((await readUserId(req.cookies.get(USER_COOKIE)?.value)) === null) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
