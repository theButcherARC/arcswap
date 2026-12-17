import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { codeEmailText, emailConfigured, sendMail } from "@/lib/server/mailer";
import {
  clientIp,
  codeSendAllowed,
  getAppUser,
  issueCode,
  recordCodeSent,
  verifyCode,
} from "@/lib/server/passwordAccount";

/**
 * Collect and verify the account email (Phase C2).
 *
 * The email is always typed by the user and proven with a 6-digit
 * code (15-minute expiry). An email silently pulled from X or
 * Google OAuth is never treated as verified. Until the mailer env
 * is configured, starting verification answers honestly instead of
 * pretending a code was sent.
 */

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function codeIdentifier(userId: string, email: string): string {
  return "email-verify:" + userId + ":" + email.toLowerCase();
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    email?: unknown;
  } | null;
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_SHAPE.test(email) || email.length > 254) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 },
    );
  }
  if (!emailConfigured()) {
    return NextResponse.json(
      {
        error:
          "Email codes are not switched on yet, so this email cannot be verified right now.",
        emailConfigured: false,
      },
      { status: 503 },
    );
  }
  try {
    const [taken] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(sql`lower(${userTable.email}) = ${email}`)
      .limit(1);
    if (taken && taken.id !== session.appUserId) {
      return NextResponse.json(
        { error: "That email is already on another VibeFlow account." },
        { status: 409 },
      );
    }
    const ip = clientIp(req);
    if (!(await codeSendAllowed(session.appUserId, ip))) {
      return NextResponse.json(
        { error: "Too many codes requested. Wait 15 minutes, then try again." },
        { status: 429 },
      );
    }
    const code = await issueCode(codeIdentifier(session.appUserId, email));
    const result = await sendMail({
      to: email,
      subject: "Your VibeFlow verification code",
      text: codeEmailText("verify", code),
    });
    if (!result.sent) {
      return NextResponse.json(
        { error: "The code email could not be sent. Try again in a minute." },
        { status: 502 },
      );
    }
    await recordCodeSent(session.appUserId, ip);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Email verification unavailable right now" },
      { status: 502 },
    );
  }
}

export async function PUT(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    email?: unknown;
    code?: unknown;
  } | null;
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!EMAIL_SHAPE.test(email) || !/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { error: "Enter the 6-digit code from the email." },
      { status: 400 },
    );
  }
  try {
    const user = await getAppUser(session.appUserId);
    if (!user) return unauthorized();
    const ok = await verifyCode(codeIdentifier(user.id, email), code);
    if (!ok) {
      return NextResponse.json(
        { error: "That code is wrong or expired. Request a new one." },
        { status: 401 },
      );
    }
    const [taken] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(sql`lower(${userTable.email}) = ${email}`)
      .limit(1);
    if (taken && taken.id !== user.id) {
      return NextResponse.json(
        { error: "That email is already on another VibeFlow account." },
        { status: 409 },
      );
    }
    await db
      .update(userTable)
      .set({ email, emailVerified: true, updatedAt: new Date() })
      .where(eq(userTable.id, user.id));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Email verification unavailable right now" },
      { status: 502 },
    );
  }
}
