import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { revokePasswordSessions } from "@/lib/server/passwordAccount";

/**
 * Sign out every password session on every device (Phase C2).
 * The Privy wallet session is separate and is not touched here;
 * the settings copy says exactly that.
 */
export async function DELETE(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    await revokePasswordSessions(session.appUserId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not sign out other devices right now" },
      { status: 502 },
    );
  }
}
