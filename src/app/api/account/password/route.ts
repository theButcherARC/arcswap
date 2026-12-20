import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  PASSWORD_RULE_COPY,
  checkPassword,
  clientIp,
  hasPassword,
  revokePasswordSessions,
  setPasswordHash,
  validPassword,
} from "@/lib/server/passwordAccount";
import { requireTotp } from "@/lib/server/twoFactor";

/**
 * Set or change the backup password (Phase C2).
 *
 * Authorized by the app session (Privy or password). A Privy-only
 * user has no Better Auth session yet, so this route writes the
 * credential row directly through the shared Argon2id hasher
 * instead of Better Auth's session-bound set-password endpoint.
 * Changing the password revokes other password sessions; the
 * Privy wallet session is never touched by this layer.
 */

async function currentSessionToken(): Promise<string | null> {
  const session = await auth.api
    .getSession({ headers: await headers() })
    .catch(() => null);
  return session?.session?.token ?? null;
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    newPassword?: unknown;
  } | null;
  if (!validPassword(body?.newPassword)) {
    return NextResponse.json({ error: PASSWORD_RULE_COPY }, { status: 400 });
  }
  try {
    if (await hasPassword(session.appUserId)) {
      return NextResponse.json(
        { error: "A password is already set. Change it with your current password." },
        { status: 409 },
      );
    }
    await setPasswordHash(session.appUserId, body.newPassword);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not set the password right now" },
      { status: 502 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    currentPassword?: unknown;
    newPassword?: unknown;
    totpCode?: unknown;
  } | null;
  if (typeof body?.currentPassword !== "string" || !body.currentPassword) {
    return NextResponse.json(
      { error: "Enter your current password." },
      { status: 400 },
    );
  }
  if (!validPassword(body?.newPassword)) {
    return NextResponse.json({ error: PASSWORD_RULE_COPY }, { status: 400 });
  }
  try {
    const matches = await checkPassword(
      session.appUserId,
      body.currentPassword,
    );
    if (!matches) {
      return NextResponse.json(
        { error: "That current password does not match." },
        { status: 401 },
      );
    }
    // Tier 1 (Phase C3): changing the password needs a TOTP code
    // once two-factor is on. Optional enrolment, so this passes
    // untouched for accounts that never turned it on.
    const totp = await requireTotp(
      session.appUserId,
      body.totpCode,
      clientIp(req),
    );
    if (!totp.ok) {
      return NextResponse.json(
        { error: totp.error },
        { status: totp.status },
      );
    }
    await setPasswordHash(session.appUserId, body.newPassword);
    await revokePasswordSessions(
      session.appUserId,
      await currentSessionToken(),
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not change the password right now" },
      { status: 502 },
    );
  }
}
