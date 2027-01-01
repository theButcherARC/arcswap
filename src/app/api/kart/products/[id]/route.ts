import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartProducts } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { ensureKartTables, kartIdentity, serializeProduct } from "@/lib/server/kart";
import { cleanText } from "@/lib/server/v11";

/** One product. Public only when approved; owner and reviewer
 *  can see it in any state. Delivery content is never here. */
export async function GET(
  req: NextRequest, { params }: { params: { id: string } },
) {
  await ensureKartTables();
  const [row] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, params.id)).limit(1);
  if (!row) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  if (row.status === "approved") {
    return NextResponse.json({ product: serializeProduct(row), cardLive: false });
  }
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const me = await kartIdentity(session.appUserId);
  if (row.sellerUserId !== session.appUserId && !me.isOwner) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  return NextResponse.json({ product: serializeProduct(row, true), cardLive: false });
}

/**
 * State changes. Seller: draft to pending_review.
 * Owner only: pending_review to approved or rejected, with a
 * review note. This is the manual copyright check.
 */
export async function PATCH(
  req: NextRequest, { params }: { params: { id: string } },
) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureKartTables();
  const [row] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, params.id)).limit(1);
  if (!row) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  const body = await req.json().catch(() => null);
  const action = cleanText(body?.action, 20);
  const me = await kartIdentity(session.appUserId);
  let next: string | null = null;
  if (action === "submit" && row.sellerUserId === session.appUserId
      && row.status === "draft") {
    next = "pending_review";
  } else if (action === "approve" && me.isOwner
      && row.status === "pending_review") {
    next = "approved";
  } else if (action === "reject" && me.isOwner
      && row.status === "pending_review") {
    next = "rejected";
  }
  if (!next) {
    return NextResponse.json(
      { error: "That change is not allowed from this state." }, { status: 409 });
  }
  const [updated] = await db.update(kartProducts).set({
    status: next,
    reviewNote: me.isOwner ? cleanText(body?.reviewNote, 500) || null : row.reviewNote,
    updatedAt: new Date(),
  }).where(eq(kartProducts.id, row.id)).returning();
  return NextResponse.json({ ok: true, product: serializeProduct(updated, true) });
}
