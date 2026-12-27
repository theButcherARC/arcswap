import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payLinkPayments, payLinks } from "@/lib/db/schema";
import {
  addEvent, effectiveStatus, ensurePayLinkTables, paidTotal,
  paymentsOf, serialize, verifyPaymentTx,
} from "@/lib/server/payLinks";

/** Record a payment only after onchain verification: successful
 * receipt, USDC transfer to this link recipient, exact tx once. */
export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  try {
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const txHash = body && typeof body.txHash === "string" ? body.txHash.trim() : "";
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      return NextResponse.json({ error: "Invalid transaction hash" }, { status: 400 });
    }
    await ensurePayLinkTables();
    const [row] = await db.select().from(payLinks)
      .where(eq(payLinks.slug, params.slug)).limit(1);
    if (!row) return NextResponse.json({ error: "Link not found" }, { status: 404 });
    const existing = await db.select().from(payLinkPayments)
      .where(eq(payLinkPayments.txHash, txHash)).limit(1);
    if (existing.length) {
      return NextResponse.json({ link: await serialize(row, false), alreadyRecorded: true });
    }
    const paid = paidTotal(await paymentsOf(row.id));
    const status = effectiveStatus(row, paid);
    if (status === "paused" || status === "expired") {
      return NextResponse.json(
        { error: "This link is " + status + ". The payment was not recorded. Contact the freelancer." },
        { status: 409 },
      );
    }
    const verified = await verifyPaymentTx(txHash, row.recipientWallet);
    if (!verified) {
      return NextResponse.json(
        { error: "Payment not verified on Arc yet. Wait a few seconds and try again." },
        { status: 422 },
      );
    }
    await db.insert(payLinkPayments).values({
      id: randomUUID(), payLinkId: row.id, txHash,
      payerWallet: verified.from, amount: verified.amount,
      chainId: 5042, blockNumber: verified.blockNumber, paidAt: verified.paidAt,
    });
    await addEvent(row.id, "payment", "Verified payment " + verified.amount + " USDC, tx " + txHash);
    return NextResponse.json({ link: await serialize(row, false) });
  } catch {
    return NextResponse.json({ error: "Verification unavailable right now" }, { status: 502 });
  }
}
