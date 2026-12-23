import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  clientIp,
  recordSignInFailure,
  resolveIdentifier,
  signInLockedOut,
} from "@/lib/server/passwordAccount";

/**
 * VibeID + password sign-in (Phase C2), the third door on /welcome.
 *
 * The identifier is the VibeID handle, the interim account name, or
 * the email. It resolves to the app user here, then Better Auth
 * verifies the Argon2id credential and issues the app session
 * cookie. Failed attempts feed the per-account lockout (5 per 15
 * minutes) and the IP throttle; Better Auth also rate-limits its
 * own sign-in endpoint per IP for direct calls.
 *
 * This session opens the app account only. Signing a payment still
 * requires the wallet layer (Privy session), never this session.
 */

const GENERIC_ERROR =
  "That VibeID or email and password do not match. Check both, then try again.";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    identifier?: unknown;
    password?: unknown;
  } | null;
  const identifier =
    typeof body?.identifier === "string" ? body.identifier.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!identifier || !password || password.length > 128 || identifier.length > 254) {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
  }
  const ip = clientIp(req);
  try {
    const user = await resolveIdentifier(identifier);
    if (await signInLockedOut(user?.id ?? null, ip)) {
      return NextResponse.json(
        {
          error:
            "Too many failed sign-ins. Wait 15 minutes, then try again, or reset your password by email code.",
        },
        { status: 429 },
      );
    }
    if (!user) {
      await recordSignInFailure(null, ip);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
    }
    const response = await auth.api.signInEmail({
      body: { email: user.email, password },
      headers: req.headers,
      asResponse: true,
    });
    if (!response.ok) {
      await recordSignInFailure(user.id, ip);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
    }
    // Forward Better Auth's session cookie untouched.
    const out = NextResponse.json({ ok: true });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) out.headers.set("set-cookie", setCookie);
    return out;
  } catch {
    return NextResponse.json(
      { error: "Password sign-in unavailable right now" },
      { status: 502 },
    );
  }
}
