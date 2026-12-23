import { db } from '@/lib/db'
import { scheduledBatches } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import { requireAppSession, unauthorized } from '@/lib/server/appSession'
import { NextRequest, NextResponse } from 'next/server'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();

  const { id } = await params
  const body = await req.json().catch(() => null)
  const status = body?.status
  if (status !== 'sent' && status !== 'cancelled') {
    return NextResponse.json(
      { error: 'Status must be sent or cancelled' },
      { status: 400 },
    )
  }
  // A txHash, when present, must be a real transaction hash.
  // Absent stays absent: marking sent without one keeps the
  // stored value, as before.
  const txHash = body?.txHash
  if (
    txHash !== undefined &&
    txHash !== null &&
    txHash !== '' &&
    (typeof txHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(txHash))
  ) {
    return NextResponse.json(
      { error: 'txHash must be 0x followed by 64 hex characters' },
      { status: 400 },
    )
  }

  const [row] = await db
    .select({ id: scheduledBatches.id, status: scheduledBatches.status })
    .from(scheduledBatches)
    .where(
      and(
        eq(scheduledBatches.id, id),
        eq(scheduledBatches.userId, session.appUserId),
      ),
    )
    .limit(1)

  if (!row) {
    return NextResponse.json({ error: 'Schedule not found' }, { status: 404 })
  }

  // Only pending can move, to sent or cancelled. A sent batch
  // stays sent (re-marking sent is allowed so a late txHash can
  // still land); it can never go back to cancelled or pending,
  // and a cancelled batch cannot be revived or re-cancelled.
  const allowed =
    row.status === 'pending' ||
    (row.status === 'sent' && status === 'sent')
  if (!allowed) {
    return NextResponse.json(
      { error: 'This schedule can no longer change status' },
      { status: 409 },
    )
  }

  const updated = await db
    .update(scheduledBatches)
    .set({
      status,
      txHash:
        status === 'sent' && typeof txHash === 'string' && txHash
          ? txHash
          : undefined,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(scheduledBatches.id, id),
        eq(scheduledBatches.userId, session.appUserId),
        // Compare-and-swap on the status just checked, so a
        // concurrent transition cannot slip past the guard.
        eq(scheduledBatches.status, row.status),
      ),
    )
    .returning({ id: scheduledBatches.id })

  if (updated.length === 0) {
    return NextResponse.json(
      { error: 'This schedule can no longer change status' },
      { status: 409 },
    )
  }

  return NextResponse.json({ success: true })
}
