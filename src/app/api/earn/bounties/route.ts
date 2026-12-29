import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { earnBounties } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { cleanText, ensureV11Tables, futureDate, validUsdcAmount } from "@/lib/server/v11";

/**
 * Earn bounty drafts (V1.1). A draft locks no money and lists
 * nothing publicly. It becomes a real bounty only when the
 * escrow contract is live, reviewed, and funded by the poster
 * signing their own transaction. Owner-only reads and writes.
 */
export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureV11Tables();
  const rows = await db.select().from(earnBounties)
    .where(eq(earnBounties.ownerUserId, session.appUserId))
    .orderBy(desc(earnBounties.createdAt)).limit(50);
  return NextResponse.json({
    escrowLive: false,
    bounties: rows.map((r) => ({
      id: r.id, title: r.title, description: r.description,
      rewardAmount: r.rewardAmount, status: r.status,
      deadlineAt: r.deadlineAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("earn:" + session.appUserId, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many drafts this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const title = cleanText(body?.title, 120);
  const description = cleanText(body?.description, 2000);
  if (title.length < 8 || description.length < 30) {
    return NextResponse.json({ error: "Give the bounty a clear title and a description of at least 30 characters." }, { status: 400 });
  }
  if (!validUsdcAmount(body?.rewardAmount, 100000)) {
    return NextResponse.json({ error: "Reward must be above 0 and up to 100,000 USDC, with at most 6 decimal places." }, { status: 400 });
  }
  const deadlineAt = body?.deadlineAt ? futureDate(body.deadlineAt, 180) : null;
  if (body?.deadlineAt && !deadlineAt) {
    return NextResponse.json({ error: "Deadline must be in the future, within 180 days." }, { status: 400 });
  }
  await ensureV11Tables();
  const id = randomUUID();
  await db.insert(earnBounties).values({
    id, ownerUserId: session.appUserId, title, description,
    rewardAmount: String(body.rewardAmount), status: "draft", deadlineAt,
  });
  return NextResponse.json({ ok: true, id, status: "draft", escrowLive: false });
}
