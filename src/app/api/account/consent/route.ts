import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { consentState, recordConsent } from "@/lib/server/consent";

/**
 * Consent agreement (Haroon order, 2026-12-20).
 *
 * GET reports the current Terms and Privacy version and whether
 * this account has agreed to it. POST records the explicit agree
 * action for the current version; the version is taken from the
 * server constant, never from the request body, so a client
 * cannot agree to a version that is not current.
 */

export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    return NextResponse.json(await consentState(session.appUserId));
  } catch {
    return NextResponse.json(
      { error: "Consent state unavailable right now." },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    return NextResponse.json(await recordConsent(session.appUserId));
  } catch {
    return NextResponse.json(
      { error: "Could not record your agreement. Try again." },
      { status: 502 },
    );
  }
}
