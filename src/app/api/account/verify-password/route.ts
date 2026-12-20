import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  checkPassword,
  clientIp,
  hasPassword,
  recordSignInFailure,
  signInLockedOut,
} from "@/lib/server/passwordAccount";
import { requireTotp } from "@/lib/server/twoFactor";

/**
 * Password confirmation for sensitive actions (Phase C4).
 *
 * Key export initiation sits behind this check, and behind a
 * TOTP code too once two-factor is on (Phase C3 tier 1). The
 * route only answers whether the backup password
 * matches; it never touches wallet keys, recovery, or export.
 * Failed attempts share the sign-in lockout: 5 failures per
 * 15 minutes per account, plus the IP throttle.
 */

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    password?: unknown;
    totpCode?: unknown;
  } | null;
  if (typeof body?.password !== "string" || !body.password) {
    return NextResponse.json(
      { error: "Enter your backup password." },
      { status: 400 },
    );
  }
  try {
    if (!(await hasPassword(session.appUserId))) {
      return NextResponse.json(
        { error: "Set your backup password first, then come back here." },
        { status: 409 },
      );
    }
    const ip = clientIp(req);
    if (await signInLockedOut(session.appUserId, ip)) {
      return NextResponse.json(
        {
          error:
            "Too many wrong attempts. Wait 15 minutes, then try again.",
        },
        { status: 429 },
      );
    }
    const matches = await checkPassword(session.appUserId, body.password);
    if (!matches) {
      await recordSignInFailure(session.appUserId, ip);
      return NextResponse.json(
        { error: "That password does not match." },
        { status: 401 },
      );
    }
    const totp = await requireTotp(session.appUserId, body.totpCode, ip);
    if (!totp.ok) {
      return NextResponse.json(
        { error: totp.error },
        { status: totp.status },
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not check the password right now" },
      { status: 502 },
    );
  }
}
