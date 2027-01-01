import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartOrders, kartProducts } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { ensureKartTables } from "@/lib/server/kart";

/**
 * Download the delivery file. Buyer only, paid order only,
 * checked on every request. The file hash on the product page
 * and receipt lets the buyer prove the file is the one sold.
 */
export async function GET(
  req: NextRequest, { params }: { params: { id: string } },
) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureKartTables();
  const [order] = await db.select().from(kartOrders)
    .where(eq(kartOrders.id, params.id)).limit(1);
  if (!order || order.buyerUserId !== session.appUserId) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.status !== "paid") {
    return NextResponse.json(
      { error: "Pay first. The download unlocks after onchain verification." },
      { status: 403 });
  }
  const [product] = await db.select().from(kartProducts)
    .where(eq(kartProducts.id, order.productId)).limit(1);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  await db.update(kartOrders).set({
    downloadCount: sql`${kartOrders.downloadCount} + 1`,
    updatedAt: new Date(),
  }).where(eq(kartOrders.id, order.id));
  if (product.deliveryLink) {
    return NextResponse.json({
      deliveryLink: product.deliveryLink,
      note: "Your delivery link. Keep it private, it is for your purchase.",
    }, { headers: { "Cache-Control": "no-store" } });
  }
  return new NextResponse(product.deliveryContent, {
    headers: {
      "Content-Type": product.fileType + "; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="' + product.fileName.replace(/"/g, "") + '"',
      "X-File-Sha256": product.fileHash,
      "Cache-Control": "no-store",
    },
  });
}
