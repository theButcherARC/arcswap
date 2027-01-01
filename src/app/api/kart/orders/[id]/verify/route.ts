import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartOrders, kartProducts } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { ensureKartTables, serializeOrder, verifyKartTx } from "@/lib/server/kart";

/**
 * Mark an order paid, only from onchain proof: one Arc tx with
 * the seller net to the seller and the 5 percent fee to the fee
 * recipient. A tx hash can pay for one order only.
 */
export async function POST(
  req: NextRequest, { params }: { params: { id: string } },
) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = await req.json().catch(() => null);
  const txHash = typeof body?.txHash === "string" ? body.txHash.trim() : "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return NextResponse.json({ error: "Send the payment tx hash." }, { status: 400 });
  }
  await ensureKartTables();
  const [order] = await db.select().from(kartOrders)
    .where(eq(kartOrders.id, params.id)).limit(1);
  if (!order || order.buyerUserId !== session.appUserId) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  const [product] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, order.productId)).limit(1);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  if (order.status === "paid") {
    return NextResponse.json({
      ok: true, order: serializeOrder(order, product.title),
      receipt: receiptOf(order, product.title, product.fileHash),
    });
  }
  const [used] = await db.select({ id: kartOrders.id }).from(kartOrders)
    .where(eq(kartOrders.txHash, txHash)).limit(1);
  if (used) {
    return NextResponse.json(
      { error: "That payment already paid for another order." }, { status: 409 });
  }
  const proof = await verifyKartTx(
    txHash, product.sellerWallet, order.sellerNetUsdc, order.feeUsdc);
  if (!proof) {
    return NextResponse.json({
      error: "Payment not verified on Arc yet. Wait a minute and try again. "
        + "The tx must pay the seller net and the 5 percent fee in one checkout.",
    }, { status: 422 });
  }
  const [updated] = await db.update(kartOrders).set({
    status: "paid",
    txHash,
    payerWallet: proof.payer,
    paidAt: proof.paidAt,
    updatedAt: new Date(),
  }).where(eq(kartOrders.id, order.id)).returning();
  return NextResponse.json({
    ok: true,
    order: serializeOrder(updated, product.title),
    receipt: receiptOf(updated, product.title, product.fileHash),
  });
}

function receiptOf(
  o: typeof kartOrders.$inferSelect, title: string, fileHash: string,
) {
  return {
    product: title,
    priceUsdc: o.priceUsdc,
    feeUsdc: o.feeUsdc,
    sellerNetUsdc: o.sellerNetUsdc,
    txHash: o.txHash,
    explorer: o.txHash ? "https://explorer.arc.io/tx/" + o.txHash : null,
    fileHashSha256: fileHash,
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
  };
}
