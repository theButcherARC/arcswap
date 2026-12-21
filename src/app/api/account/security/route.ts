import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { emailConfigured } from "@/lib/server/mailer";
import {
  getAppUser,
  hasPassword,
  isPlaceholderEmail,
} from "@/lib/server/passwordAccount";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { privyLinks } from "@/lib/db/schema";
import { twoFactorState } from "@/lib/server/twoFactor";
import { cachedClaimsForUser } from "@/lib/server/vibeIdClaim";
import { arc } from "@/constants/chains";
import { consentState } from "@/lib/server/consent";

/**
 * Account security state for the signed-in user (Phase C2): whether
 * the mandatory backup password is set, the verified email state,
 * and whether email codes can be sent at all. Accepts either the
 * Privy session or the password session; the response names no
 * secret and no wallet material.
 */
export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    const user = await getAppUser(session.appUserId);
    if (!user) return unauthorized();
    const placeholder = isPlaceholderEmail(user.email);
    const [link] = await db
      .select({
        xSubject: privyLinks.xSubject,
        xUsername: privyLinks.xUsername,
        googleSubject: privyLinks.googleSubject,
        googleEmail: privyLinks.googleEmail,
      })
      .from(privyLinks)
      .where(eq(privyLinks.userId, user.id))
      .limit(1)
      .catch(() => [null]);
    return NextResponse.json({
      hasPassword: await hasPassword(user.id),
      username: user.username,
      claimedHandle:
        (await cachedClaimsForUser(user.id).catch(() => [])).find(
          (c) => c.chainId === arc.id,
        )?.handle ?? null,
      email: placeholder ? null : user.email,
      emailVerified: !placeholder && user.emailVerified,
      emailConfigured: emailConfigured(),
      sessionSource: session.source,
      xLinked: Boolean(link?.xSubject),
      xUsername: link?.xUsername ?? null,
      googleLinked: Boolean(link?.googleSubject),
      googleEmail: link?.googleEmail ?? null,
      twoFactor: await twoFactorState(user.id),
      consent: await consentState(user.id).catch(() => null),
    });
  } catch {
    return NextResponse.json(
      { error: "Account security unavailable right now" },
      { status: 502 },
    );
  }
}
