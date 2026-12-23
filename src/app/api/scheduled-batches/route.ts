import { db } from '@/lib/db'
import { scheduledBatches } from '@/lib/db/schema'
import { desc, eq } from 'drizzle-orm'
import { requireAppSession, unauthorized } from '@/lib/server/appSession'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'

const MAX_RECIPIENTS = 100
const MAX_AMOUNT = 1000000

// USDC and EURC carry 6 decimal places on chain, so an amount
// with more precision can never be paid as written. The scaled
// comparison tolerates float representation error (about 0.0003
// at the 1,000,000 cap) while a 7th decimal place is 0.1 scaled
// units and still rejects.
function validAmount(amount: unknown): amount is number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return false
  if (amount <= 0 || amount > MAX_AMOUNT) return false
  const scaled = amount * 1000000
  return Math.abs(scaled - Math.round(scaled)) <= 0.001
}

interface ScheduledRecipient {
  name: string
  address: string
  amount: number
}

export async function GET(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();

  const rows = await db
    .select()
    .from(scheduledBatches)
    .where(eq(scheduledBatches.userId, session.appUserId))
    .orderBy(desc(scheduledBatches.scheduledFor))

  return NextResponse.json({
    schedules: rows.map((r) => ({
      id: r.id,
      tokenSymbol: r.tokenSymbol,
      totalAmount: r.totalAmount,
      recipients: JSON.parse(r.recipients) as ScheduledRecipient[],
      memo: r.memo ?? '',
      scheduledFor: r.scheduledFor.toISOString(),
      status: r.status,
      txHash: r.txHash ?? '',
      createdAt: r.createdAt.toISOString(),
    })),
  })
}

export async function POST(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();

  const body = await req.json().catch(() => null)
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const tokenSymbol: string = body.tokenSymbol === 'EURC' ? 'EURC' : 'USDC'
  const recipients: ScheduledRecipient[] = Array.isArray(body.recipients)
    ? body.recipients
    : []

  if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS) {
    return NextResponse.json(
      { error: `Add between 1 and ${MAX_RECIPIENTS} recipients` },
      { status: 400 },
    )
  }

  for (const r of recipients) {
    if (
      !r ||
      typeof r.address !== 'string' ||
      !/^0x[0-9a-fA-F]{40}$/.test(r.address)
    ) {
      return NextResponse.json(
        { error: 'Every recipient needs a valid wallet address' },
        { status: 400 },
      )
    }
    if (!validAmount(r.amount)) {
      return NextResponse.json(
        {
          error:
            'Every recipient needs an amount above 0 and up to 1,000,000, with at most 6 decimal places',
        },
        { status: 400 },
      )
    }
  }

  const scheduledFor = new Date(body.scheduledFor)
  if (
    Number.isNaN(scheduledFor.getTime()) ||
    scheduledFor.getTime() <= Date.now()
  ) {
    return NextResponse.json(
      { error: 'Pick a date and time in the future' },
      { status: 400 },
    )
  }

  const totalAmount = recipients.reduce((sum, r) => sum + r.amount, 0)
  const memo = typeof body.memo === 'string' ? body.memo.slice(0, 100) : ''

  const id = randomUUID()
  await db.insert(scheduledBatches).values({
    id,
    userId: session.appUserId,
    tokenSymbol,
    totalAmount: totalAmount.toFixed(2),
    recipients: JSON.stringify(
      recipients.map((r) => ({
        name: String(r.name || '').slice(0, 60),
        address: r.address,
        amount: r.amount,
      })),
    ),
    memo,
    scheduledFor,
    status: 'pending',
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  return NextResponse.json({ success: true, id })
}
