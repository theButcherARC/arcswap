import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  checkPassword,
  clientIp,
  getAppUser,
  hasPassword,
  recordSignInFailure,
  signInLockedOut,
} from "@/lib/server/passwordAccount";
import {
  disableTwoFactor,
  enableTwoFactor,
  regenerateBackupCodes,
  startEnrolment,
  verifyTwoFactorCode,
} from "@/lib/server/twoFactor";

/**
 * TOTP two-factor enrolment and management (Phase C3).
 *
 * Authorized by the app session (Privy or password), like the C2
 * password routes, because Privy-only users have no Better Auth
 * session for the framework plugin endpoints. Enrolment is
 * optional; once on, disabling needs the backup password plus a
 * current code, and new backup codes need a current code.
 */

async function body(req: NextRequest) {
  return (await req.json().catch(() => null)) as {
    code?: unknown;
    password?: unknown;
  } | null;
}

function codeOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Start setup: returns the secret once, for QR and manual entry. */
export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    const user = await getAppUser(session.appUserId);
    const accountName =
      user?.vibeId ?? user?.username ?? user?.email ?? "account";
    const started = await startEnrolment(session.appUserId, accountName);
    if (started === "already-enabled") {
      return NextResponse.json(
        { error: "Two-factor is already turned on." },
        { status: 409 },
      );
    }
    return NextResponse.json(started);
  } catch {
    return NextResponse.json(
      { error: "Could not start two-factor setup right now" },
      { status: 502 },
    );
  }
}

/** Finish setup: first code proves the app, backup codes issue. */
export async function PUT(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const code = codeOf((await body(req))?.code);
  if (!code) {
    return NextResponse.json(
      { error: "Enter the 6-digit code from your authenticator app." },
      { status: 400 },
    );
  }
  try {
    const result = await enableTwoFactor(
      session.appUserId,
      code,
      clientIp(req),
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    }
    return NextResponse.json({ ok: true, backupCodes: result.backupCodes });
  } catch {
    return NextResponse.json(
      { error: "Could not turn on two-factor right now" },
      { status: 502 },
    );
  }
}

/** New backup codes, behind a current code. Old codes die. */
export async function PATCH(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const code = codeOf((await body(req))?.code);
  if (!code) {
    return NextResponse.json(
      { error: "Enter the 6-digit code from your authenticator app." },
      { status: 400 },
    );
  }
  try {
    const result = await regenerateBackupCodes(
      session.appUserId,
      code,
      clientIp(req),
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    }
    return NextResponse.json({ ok: true, backupCodes: result.backupCodes });
  } catch {
    return NextResponse.json(
      { error: "Could not make new backup codes right now" },
      { status: 502 },
    );
  }
}

/** Turn off: backup password plus a current code, both checked. */
export async function DELETE(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const parsed = await body(req);
  const code = codeOf(parsed?.code);
  const password =
    typeof parsed?.password === "string" && parsed.password
      ? parsed.password
      : null;
  if (!password) {
    return NextResponse.json(
      { error: "Enter your backup password." },
      { status: 400 },
    );
  }
  if (!code) {
    return NextResponse.json(
      { error: "Enter the 6-digit code from your authenticator app." },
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
        { error: "Too many wrong attempts. Wait 15 minutes, then try again." },
        { status: 429 },
      );
    }
    if (!(await checkPassword(session.appUserId, password))) {
      await recordSignInFailure(session.appUserId, ip);
      return NextResponse.json(
        { error: "That password does not match." },
        { status: 401 },
      );
    }
    const check = await verifyTwoFactorCode(session.appUserId, code, ip);
    if (!check.ok) {
      return NextResponse.json(
        { error: check.error },
        { status: check.status },
      );
    }
    await disableTwoFactor(session.appUserId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not turn off two-factor right now" },
      { status: 502 },
    );
  }
}
