import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { giveCampaigns } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { cleanText, ensureV11Tables, futureDate, validUsdcAmount } from "@/lib/server/v11";

/**
 * VibeGive campaign drafts (V1.1). A draft collects nothing and
 * publishes nothing. Donations open only when the giving rail
 * is live with public receipts, and the page says so plainly.
 */
export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureV11Tables();
  const rows = await db.select().from(giveCampaigns)
    .where(eq(giveCampaigns.ownerUserId, session.appUserId))
    .orderBy(desc(giveCampaigns.createdAt)).limit(50);
  return NextResponse.json({
    donationsLive: false,
    campaigns: rows.map((r) => ({
      id: r.id, title: r.title, cause: r.cause, goalAmount: r.goalAmount,
      status: r.status, endsAt: r.endsAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("give:" + session.appUserId, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many drafts this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const title = cleanText(body?.title, 120);
  const cause = cleanText(body?.cause, 2000);
  if (title.length < 8 || cause.length < 30) {
    return NextResponse.json({ error: "Give the campaign a clear title and a cause of at least 30 characters." }, { status: 400 });
  }
  if (!validUsdcAmount(body?.goalAmount, 1000000)) {
    return NextResponse.json({ error: "Goal must be above 0 and up to 1,000,000 USDC." }, { status: 400 });
  }
  const endsAt = body?.endsAt ? futureDate(body.endsAt, 365) : null;
  if (body?.endsAt && !endsAt) {
    return NextResponse.json({ error: "End date must be in the future, within a year." }, { status: 400 });
  }
  await ensureV11Tables();
  const id = randomUUID();
  await db.insert(giveCampaigns).values({
    id, ownerUserId: session.appUserId, title, cause,
    goalAmount: String(body.goalAmount), status: "draft", endsAt,
  });
  return NextResponse.json({ ok: true, id, status: "draft", donationsLive: false });
}
