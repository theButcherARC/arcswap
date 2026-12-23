import { db } from '@/lib/db'
import { socialProfiles } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { NextRequest, NextResponse } from 'next/server'
import { requireAppSession, unauthorized } from '@/lib/server/appSession'
import { claimedWalletForHandle } from '@/lib/server/vibeIdClaim'

export async function GET(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session, resolved by requireAppSession.
  const session = await requireAppSession(req);
  if (!session) return unauthorized();

  try {
    const identifier = req.nextUrl.searchParams.get('username') ?? req.nextUrl.searchParams.get('identifier')
    if (!identifier) {
      return NextResponse.json({ error: 'identifier is required' }, { status: 400 })
    }

    const clean = identifier.replace(/^@/, '').trim().toLowerCase()
    if (!clean) {
      return NextResponse.json({ error: 'identifier is required' }, { status: 400 })
    }

    // The claimed VibeID handle resolves first, from the claim cache
    // that was verified against the registry onchain (Phase D).
    // There is no payment code; the claimed handle is the VibeID.
    const claimedWallet = await claimedWalletForHandle(clean).catch(() => null)
    if (claimedWallet) {
      return NextResponse.json({
        username: clean,
        address: claimedWallet,
        verified: true,
      })
    }

    // Then the linked X username, for handles not claimed yet.
    const rows = await db
      .select()
      .from(socialProfiles)
      .where(eq(socialProfiles.username, clean))
      .limit(1)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'not_registered' }, { status: 404 })
    }

    return NextResponse.json({
      username: rows[0].username,
      address:  rows[0].walletAddress,
      verified: rows[0].verified,
    })
  } catch (e) {
    console.error('social/resolve failed', e)
    return NextResponse.json(
      { error: 'Could not resolve that handle right now' },
      { status: 500 },
    )
  }
}
