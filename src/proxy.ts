import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, isLoggedIn } from "@/lib/auth";

// /api/sync keeps its own CRON_SECRET bearer check, so cron calls need no login cookie.
const OPEN = ["/login", "/api/login", "/api/sync"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN.includes(pathname) || (await isLoggedIn(request.cookies.get(COOKIE)?.value))) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
