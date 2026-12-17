import { NextRequest, NextResponse } from "next/server";
import { codeEmailText, emailConfigured, sendMail } from "@/lib/server/mailer";
import {
  PASSWORD_RULE_COPY,
  clientIp,
  codeSendAllowed,
  isPlaceholderEmail,
  issueCode,
  recordCodeSent,
  resolveIdentifier,
  revokePasswordSessions,
  setPasswordHash,
  validPassword,
  verifyCode,
} from "@/lib/server/passwordAccount";

/**
 * Password reset by email code (Phase C2).
 *
 * Starting a reset always answers the same way, whether the
 * account exists or not, so the endpoint cannot be used to probe
 * which VibeIDs or emails are registered. The code goes only to
 * the verified email on the account, expires in 15 minutes, and
 * resetting revokes every password session. It cannot call any
 * Privy wallet recovery, export or provisioning function: this
 * module has no path to the wallet layer at all.
 */

function codeIdentifier(userId: string): string {
  return "password-reset:" + userId;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    identifier?: unknown;
  } | null;
  const identifier =
    typeof body?.identifier === "string" ? body.identifier.trim() : "";
  const generic = NextResponse.json({
    ok: true,
    emailConfigured: emailConfigured(),
    message:
      "If that account has a verified email, a reset code is on its way. The code expires in 15 minutes.",
  });
  if (!identifier || !emailConfigured()) return generic;
  try {
    const user = await resolveIdentifier(identifier);
    if (!user || isPlaceholderEmail(user.email) || !user.emailVerified) {
      return generic;
    }
    const ip = clientIp(req);
    if (!(await codeSendAllowed(user.id, ip))) return generic;
    const code = await issueCode(codeIdentifier(user.id));
    const result = await sendMail({
      to: user.email,
      subject: "Your VibeFlow password reset code",
      text: codeEmailText("reset", code),
    });
    if (result.sent) await recordCodeSent(user.id, ip);
    return generic;
  } catch {
    return generic;
  }
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    identifier?: unknown;
    code?: unknown;
    newPassword?: unknown;
  } | null;
  const identifier =
    typeof body?.identifier === "string" ? body.identifier.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!validPassword(body?.newPassword)) {
    return NextResponse.json({ error: PASSWORD_RULE_COPY }, { status: 400 });
  }
  if (!identifier || !/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { error: "Enter the 6-digit code from the email." },
      { status: 400 },
    );
  }
  try {
    const user = await resolveIdentifier(identifier);
    const ok = user
      ? await verifyCode(codeIdentifier(user.id), code)
      : false;
    if (!user || !ok) {
      return NextResponse.json(
        { error: "That code is wrong or expired. Request a new one." },
        { status: 401 },
      );
    }
    await setPasswordHash(user.id, body.newPassword);
    await revokePasswordSessions(user.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Password reset unavailable right now" },
      { status: 502 },
    );
  }
}
