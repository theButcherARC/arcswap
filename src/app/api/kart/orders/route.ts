import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartOrders, kartProducts } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  ensureKartTables, kartIdentity, serializeOrder, splitPrice,
  KART_IDENTITY_ERROR,
  KART_BATCHPAY, KART_FEE_RECIPIENT, KART_USDC,
} from "@/lib/server/kart";
import { rateLimited } from "@/lib/server/rateLimit";

/**
 * Kart orders. Creating an order moves no money; it fixes the
 * price, the 5 percent fee line and the seller net so checkout
 * signs exactly those numbers. The order turns paid only when
 * /verify finds both transfers onchain.
 */
export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureKartTables();
  const mine = await db.select().from(kartOrders)
    .where(eq(kartOrders.buyerUserId, session.appUserId))
    .orderBy(desc(kartOrders.createdAt)).limit(60);
  const sales = await db.select().from(kartOrders)
    .where(eq(kartOrders.sellerUserId, session.appUserId))
    .orderBy(desc(kartOrders.createdAt)).limit(60);
  const titles = new Map<string, string>();
  for (const o of [...mine, ...sales]) {
    if (!titles.has(o.productId)) {
      const [p] = await db.select({ title: kartProducts.title })
        .from(kartProducts).where(eq(kartProducts.id, o.productId)).limit(1);
      titles.set(o.productId, p?.title ?? "Product");
    }
  }
  return NextResponse.json({
    orders: mine.map((o) => serializeOrder(o, titles.get(o.productId))),
    sales: sales.map((o) => serializeOrder(o, titles.get(o.productId))),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("kart-order:" + session.appUserId, 30, 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many orders this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const productId = typeof body?.productId === "string" ? body.productId : "";
  await ensureKartTables();
  const [product] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, productId)).limit(1);
  if (!product || product.status !== "approved") {
    return NextResponse.json(
      { error: "This product is not on sale." }, { status: 404 });
  }
  const me = await kartIdentity(session.appUserId);
  if (!me.canUseKart) {
    return NextResponse.json({ error: KART_IDENTITY_ERROR }, { status: 403 });
  }
  if (product.sellerUserId === session.appUserId) {
    return NextResponse.json(
      { error: "This is your own product. No need to buy it." }, { status: 400 });
  }
  const split = splitPrice(product.priceUsdc);
  const id = randomUUID();
  const [order] = await db.insert(kartOrders).values({
    id,
    productId: product.id,
    buyerUserId: session.appUserId,
    sellerUserId: product.sellerUserId,
    priceUsdc: split.price,
    feeUsdc: split.fee,
    sellerNetUsdc: split.net,
    status: "created",
  }).returning();
  return NextResponse.json({
    ok: true,
    order: serializeOrder(order, product.title),
    checkout: {
      token: KART_USDC,
      batchPay: KART_BATCHPAY,
      sellerWallet: product.sellerWallet,
      feeRecipient: KART_FEE_RECIPIENT,
      totalUsdc: split.price,
      sellerNetUsdc: split.net,
      feeUsdc: split.fee,
      feePercent: 5,
    },
  }, { status: 201 });
}
