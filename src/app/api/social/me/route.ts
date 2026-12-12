import { db } from '@/lib/db'
import { account, user as userTable } from '@/lib/db/schema'
import { generateVibeId } from '@/utils/vibeId'
import { and, eq, ne } from 'drizzle-orm'
import { NextRequest, NextResponse } from 'next/server'
import { requireAppSession, unauthorized } from '@/lib/server/appSession'

interface XProfileResponse {
  data?: {
    id?: string
    username?: string
    name?: string
    profile_image_url?: string
  }
}

export async function GET(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();

  const [dbUser] = await db
    .select({ username: userTable.username, name: userTable.name, image: userTable.image, vibeId: userTable.vibeId })
    .from(userTable)
    .where(eq(userTable.id, session.appUserId))
    .limit(1)

  if (!dbUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  // Assign a unique VibeID if missing
  let vibeId = dbUser.vibeId
  if (!vibeId) {
    let candidate = ''
    for (let attempt = 0; attempt < 10; attempt++) {
      candidate = generateVibeId()
      const collision = await db
        .select({ id: userTable.id })
        .from(userTable)
        .where(and(eq(userTable.vibeId, candidate), ne(userTable.id, session.appUserId)))
        .limit(1)
      if (collision.length === 0) break
    }
    vibeId = candidate
    await db.update(userTable).set({ vibeId, updatedAt: new Date() }).where(eq(userTable.id, session.appUserId))
  }

  if (dbUser.username?.trim()) {
    // Best-effort refresh of name and avatar from X. Stored avatar URLs go
    // stale when the X profile picture changes (the old file 404s), so heal
    // them here. Never blocks or fails the response.
    let name = dbUser.name
    let image = dbUser.image
    try {
      const [xAccount] = await db
        .select({ accessToken: account.accessToken })
        .from(account)
        .where(and(eq(account.userId, session.appUserId), eq(account.providerId, 'twitter')))
        .limit(1)
      if (xAccount?.accessToken) {
        const xResponse = await fetch(
          'https://api.x.com/2/users/me?user.fields=name,profile_image_url',
          {
            headers: { Authorization: `Bearer ${xAccount.accessToken}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          },
        )
        if (xResponse.ok) {
          const xProfile = (await xResponse.json()) as XProfileResponse
          const updates: { name?: string; image?: string } = {}
          const freshImage = xProfile.data?.profile_image_url?.trim()
          const freshName = xProfile.data?.name?.trim()
          if (freshImage && freshImage !== dbUser.image) updates.image = freshImage
          if (freshName && freshName !== dbUser.name) updates.name = freshName
          if (Object.keys(updates).length > 0) {
            await db
              .update(userTable)
              .set({ ...updates, updatedAt: new Date() })
              .where(eq(userTable.id, session.appUserId))
            name = updates.name ?? name
            image = updates.image ?? image
          }
        }
      }
    } catch {
      // Stored values are good enough; the refresh retries on the next load.
    }
    return NextResponse.json({
      username: dbUser.username.trim(),
      name: name ?? '',
      image: image ?? '',
      vibeId,
    })
  }

  const [xAccount] = await db
    .select({ accessToken: account.accessToken })
    .from(account)
    .where(and(eq(account.userId, session.appUserId), eq(account.providerId, 'twitter')))
    .limit(1)

  if (!xAccount?.accessToken) {
    return NextResponse.json(
      { error: 'X account token is unavailable. Please reconnect X.' },
      { status: 409 },
    )
  }

  const xResponse = await fetch(
    'https://api.x.com/2/users/me?user.fields=id,name,username,profile_image_url',
    {
      headers: { Authorization: `Bearer ${xAccount.accessToken}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    },
  )

  if (!xResponse.ok) {
    return NextResponse.json(
      { error: 'X profile could not be verified. Please reconnect X.' },
      { status: 502 },
    )
  }

  const xProfile = (await xResponse.json()) as XProfileResponse
  const username = xProfile.data?.username?.replace(/^@/, '').trim().toLowerCase()

  if (!username) {
    return NextResponse.json(
      { error: 'X did not return a username. Please reconnect X.' },
      { status: 502 },
    )
  }

  const name = xProfile.data?.name?.trim() || dbUser.name || ''
  const image = xProfile.data?.profile_image_url || dbUser.image || ''

  await db
    .update(userTable)
    .set({ username, name, image, updatedAt: new Date() })
    .where(eq(userTable.id, session.appUserId))

  return NextResponse.json({ username, name, image, vibeId })
}
