import { db } from '@/lib/db'
import { socialProfiles } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { requireAppSession, unauthorized } from '@/lib/server/appSession'
import { xUsernameOf } from '@/lib/access'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'

export async function POST(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();

  const body = await req.json()
  const walletAddress: string = body.walletAddress
  const username: string = body.username

  if (!walletAddress || !username) {
    return NextResponse.json({ error: 'walletAddress and username are required' }, { status: 400 })
  }

  if (!/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) {
    return NextResponse.json({ error: 'Invalid wallet address' }, { status: 400 })
  }

  const clean = username.replace(/^@/, '').toLowerCase()

  // Phase E: handle linking requires a verified Privy identity
  // token carrying the linked X account. A legacy cookie-only
  // session, or an access token with no linked accounts, cannot
  // prove the handle, so it cannot claim or move one. The handle
  // being linked must be the X username on that token.
  if (session.source !== 'privy' || !session.linkedAccounts) {
    return NextResponse.json(
      { error: 'Sign in with X again, then link your own handle.' },
      { status: 403 },
    )
  }
  const own = xUsernameOf({ linkedAccounts: session.linkedAccounts })
  if (!own || own.toLowerCase() !== clean) {
    return NextResponse.json(
      { error: 'Connect X first, then link your own handle.' },
      { status: 403 },
    )
  }

  // Upsert: update if username exists for this user, insert otherwise
  const existing = await db
    .select()
    .from(socialProfiles)
    .where(eq(socialProfiles.username, clean))
    .limit(1)

  if (existing.length > 0) {
    await db
      .update(socialProfiles)
      .set({
        walletAddress,
        userId: session.appUserId,
        verified: true,
        updatedAt: new Date(),
      })
      .where(eq(socialProfiles.username, clean))
  } else {
    await db.insert(socialProfiles).values({
      id:            randomUUID(),
      username:      clean,
      xUserId:       session.appUserId,
      walletAddress,
      userId:        session.appUserId,
      verified:      true,
      addedByAdmin:  false,
      createdAt:     new Date(),
      updatedAt:     new Date(),
    })
  }

  return NextResponse.json({ success: true, username: clean, address: walletAddress })
}
