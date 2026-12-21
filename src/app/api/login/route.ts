import { NextResponse } from "next/server";
import { COOKIE, hmac, safeEqual, sessionToken } from "@/lib/auth";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
// shortcut: per-instance memory, so serverless instances count separately. Upgrade to Redis for a hard limit.
const fails = new Map<string, { n: number; reset: number }>();

export async function POST(request: Request) {
  const user = process.env.AUTH_USER;
  const pass = process.env.AUTH_PASS;
  const token = await sessionToken();
  if (!user || !pass || !token) {
    return NextResponse.json({ error: "Login is not configured" }, { status: 500 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  const rec = fails.get(ip);
  if (rec && rec.reset > now && rec.n >= MAX_FAILS) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const u = typeof body?.username === "string" ? body.username : "";
  const p = typeof body?.password === "string" ? body.password : "";
  const [uOk, pOk] = await Promise.all([
    hmac("cmp", u).then(async (h) => safeEqual(h, await hmac("cmp", user))),
    hmac("cmp", p).then(async (h) => safeEqual(h, await hmac("cmp", pass))),
  ]);

  if (!uOk || !pOk) {
    fails.set(ip, rec && rec.reset > now ? { n: rec.n + 1, reset: rec.reset } : { n: 1, reset: now + WINDOW_MS });
    return NextResponse.json({ error: "Wrong username or password" }, { status: 401 });
  }

  fails.delete(ip);
  const res = NextResponse.json({ ok: true });
  // No maxAge: a session cookie, gone when the browser closes.
  res.cookies.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  return res;
}
