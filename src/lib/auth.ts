export const COOKIE = "mp_session";

const enc = new TextEncoder();

export async function hmac(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Equal-length hex strings only (always true for hmac output), so no length leak.
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Cookie value is keyed by the password, so changing AUTH_PASS logs everyone out.
export async function sessionToken(): Promise<string | null> {
  const pass = process.env.AUTH_PASS;
  return pass ? hmac(pass, "modelpulse-session") : null;
}

export async function isLoggedIn(cookieValue: string | undefined): Promise<boolean> {
  const expected = await sessionToken();
  return !!expected && !!cookieValue && safeEqual(cookieValue, expected);
}
