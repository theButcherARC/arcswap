import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  cachedClaimsForUser,
  verifyAndCacheClaim,
} from "@/lib/server/vibeIdClaim";

/**
 * VibeID claim cache (Phase D).
 *
 * The registry contract is the truth; this route only caches a
 * claim after the server reads resolve() onchain and matches the
 * owner to the account's embedded wallet. Signing happens in the
 * wallet layer on the client; nothing here can claim, move, or
 * release a handle.
 */

export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    const claims = await cachedClaimsForUser(session.appUserId);
    return NextResponse.json({ claims });
  } catch {
    return NextResponse.json(
      { error: "Could not load your VibeID claim." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = (await req.json().catch(() => null)) as {
    handle?: unknown;
    chainId?: unknown;
    txHash?: unknown;
  } | null;
  if (!body || typeof body.handle !== "string") {
    return NextResponse.json({ error: "Handle is required." }, { status: 400 });
  }
  try {
    const result = await verifyAndCacheClaim({
      userId: session.appUserId,
      handle: body.handle,
      chainId: typeof body.chainId === "number" ? body.chainId : 5042,
      txHash: typeof body.txHash === "string" ? body.txHash : null,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ claim: result.claim });
  } catch {
    return NextResponse.json(
      { error: "Could not save your VibeID claim. The handle is still yours onchain." },
      { status: 500 },
    );
  }
}
