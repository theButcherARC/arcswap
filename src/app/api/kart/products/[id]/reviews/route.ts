import { randomUUID } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartOrders, kartProducts, kartReviews } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  ensureKartTables, kartIdentity, serializeReview,
} from "@/lib/server/kart";
import { rateLimited } from "@/lib/server/rateLimit";
import { cleanText } from "@/lib/server/v11";

/**
 * Buyer ratings and comments. Reading is public for a live
 * product. Writing needs a paid order for this product, one
 * review per buyer, editable by posting again. Seller cannot
 * review own product.
 */
export async function GET(
  req: NextRequest, { params }: { params: { id: string } },
) {
  await ensureKartTables();
  const [product] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, params.id)).limit(1);
  if (!product || product.status !== "approved") {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  const rows = await db.select().from(kartReviews)
    .where(eq(kartReviews.productId, params.id))
    .orderBy(desc(kartReviews.createdAt)).limit(60);
  const avg = rows.length
    ? Math.round((rows.reduce((a, r) => a + r.rating, 0) / rows.length) * 10) / 10
    : null;
  let canReview = false;
  let mine: ReturnType<typeof serializeReview> | null = null;
  const session = await requireAppSession(req).catch(() => null);
  if (session?.appUserId && session.appUserId !== product.sellerUserId) {
    const [order] = await db.select().from(kartOrders).where(and(
      eq(kartOrders.productId, params.id),
      eq(kartOrders.buyerUserId, session.appUserId),
      eq(kartOrders.status, "paid"),
    )).limit(1);
    canReview = Boolean(order);
    const own = rows.find((r) => r.buyerUserId === session.appUserId);
    if (own) mine = serializeReview(own);
  }
  return NextResponse.json({
    reviews: rows.map(serializeReview),
    ratingAvg: avg, ratingCount: rows.length, canReview, mine,
  });
}

export async function POST(
  req: NextRequest, { params }: { params: { id: string } },
) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("kart-review:" + session.appUserId, 20, 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many reviews this hour. Try again later." }, { status: 429 });
  }
  await ensureKartTables();
  const [product] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, params.id)).limit(1);
  if (!product || product.status !== "approved") {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  if (product.sellerUserId === session.appUserId) {
    return NextResponse.json(
      { error: "You cannot review your own product." }, { status: 403 });
  }
  const [order] = await db.select().from(kartOrders).where(and(
    eq(kartOrders.productId, params.id),
    eq(kartOrders.buyerUserId, session.appUserId),
    eq(kartOrders.status, "paid"),
  )).limit(1);
  if (!order) {
    return NextResponse.json(
      { error: "Only buyers who paid for this product can rate it." },
      { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json(
      { error: "Rating must be 1 to 5 stars." }, { status: 400 });
  }
  const comment = cleanText(body?.comment, 1000);
  const me = await kartIdentity(session.appUserId);
  const [existing] = await db.select().from(kartReviews).where(and(
    eq(kartReviews.productId, params.id),
    eq(kartReviews.buyerUserId, session.appUserId),
  )).limit(1);
  if (existing) {
    const [updated] = await db.update(kartReviews).set({
      rating, comment, buyerHandle: me.handle, updatedAt: new Date(),
    }).where(eq(kartReviews.id, existing.id)).returning();
    return NextResponse.json({ ok: true, review: serializeReview(updated) });
  }
  const [row] = await db.insert(kartReviews).values({
    id: randomUUID(), productId: params.id,
    buyerUserId: session.appUserId, buyerHandle: me.handle,
    rating, comment,
  }).returning();
  return NextResponse.json(
    { ok: true, review: serializeReview(row) }, { status: 201 });
}
