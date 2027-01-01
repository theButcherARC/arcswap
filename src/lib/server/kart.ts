import { createHash } from "crypto";
import { eq, sql } from "drizzle-orm";
import { createPublicClient, formatUnits, http } from "viem";
import { arc } from "@/constants/chains";
import { db } from "@/lib/db";
import { kartOrders, kartProducts, privyLinks, vibeidClaims } from "@/lib/db/schema";

/**
 * VibeKart by VibeFlow (Haroon Option 1, 2027-01-01).
 * Digital products and AI agent skills, paid in USDC on Arc.
 * Fee is 5 percent, shown as its own line before signing.
 * Checkout rides BatchPay v2 disperse(): one transaction pays
 * the seller 95 percent and the fee recipient 5 percent, after
 * an exact-total approval. Card payment is not live.
 * Products list only after manual review (copyright check).
 * Delivery content is stored server-side and released only to
 * a buyer whose order payment verified onchain.
 */
export const KART_FEE_PERCENT = 5;
export const KART_FEE_RECIPIENT =
  "0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE";
export const KART_BATCHPAY =
  "0x85D9d1754f3Fff8d9757DEADcD701614199F7A2B";
export const KART_USDC = "0x3600000000000000000000000000000000000000";
export const KART_OWNER_HANDLE = "the_last_dip";
export const KART_CATEGORIES = [
  "AI skill", "Prompt pack", "Template", "Guide", "Other digital product",
] as const;

let ready: Promise<void> | null = null;
export function ensureKartTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS kart_products (
        id text PRIMARY KEY, "sellerUserId" text NOT NULL, "sellerHandle" text,
        "sellerWallet" text NOT NULL, title text NOT NULL, description text NOT NULL,
        category text NOT NULL DEFAULT 'AI skill', "priceUsdc" text NOT NULL,
        license text NOT NULL, "refundPolicy" text NOT NULL,
        "previewText" text NOT NULL DEFAULT '', "fileName" text NOT NULL,
        "fileType" text NOT NULL DEFAULT 'text/markdown',
        "deliveryContent" text NOT NULL, "fileHash" text NOT NULL,
        status text NOT NULL DEFAULT 'pending_review', "reviewNote" text,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS kart_orders (
        id text PRIMARY KEY, "productId" text NOT NULL, "buyerUserId" text NOT NULL,
        "sellerUserId" text NOT NULL, "priceUsdc" text NOT NULL,
        "feeUsdc" text NOT NULL, "sellerNetUsdc" text NOT NULL,
        status text NOT NULL DEFAULT 'created', "txHash" text UNIQUE,
        "payerWallet" text, "downloadCount" integer NOT NULL DEFAULT 0,
        "paidAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now())`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/** Split a price into fee and seller net in micro-USDC, exact. */
export function splitPrice(priceUsdc: string) {
  const micro = BigInt(Math.round(Number(priceUsdc) * 1_000_000));
  const fee = (micro * BigInt(KART_FEE_PERCENT)) / BigInt(100);
  const net = micro - fee;
  const fmt = (v: bigint) =>
    formatUnits(v, 6).replace(/\.?0+$/, "") || "0";
  return { price: fmt(micro), fee: fmt(fee), net: fmt(net), micro, feeMicro: fee, netMicro: net };
}

export function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export type KartProductRow = typeof kartProducts.$inferSelect;
export type KartOrderRow = typeof kartOrders.$inferSelect;

/** Public shape. Delivery content never leaves through here. */
export function serializeProduct(p: KartProductRow, owner = false) {
  const split = splitPrice(p.priceUsdc);
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    category: p.category,
    priceUsdc: split.price,
    feeUsdc: split.fee,
    sellerNetUsdc: split.net,
    feePercent: KART_FEE_PERCENT,
    license: p.license,
    refundPolicy: p.refundPolicy,
    previewText: p.previewText,
    fileName: p.fileName,
    fileType: p.fileType,
    fileSizeBytes: Buffer.byteLength(p.deliveryContent, "utf8"),
    fileHash: p.fileHash,
    sellerHandle: p.sellerHandle,
    sellerWallet: p.sellerWallet,
    status: p.status,
    reviewNote: owner ? p.reviewNote : undefined,
    createdAt: p.createdAt.toISOString(),
  };
}

export function serializeOrder(o: KartOrderRow, productTitle?: string) {
  return {
    id: o.id,
    productId: o.productId,
    productTitle: productTitle ?? null,
    priceUsdc: o.priceUsdc,
    feeUsdc: o.feeUsdc,
    sellerNetUsdc: o.sellerNetUsdc,
    status: o.status,
    txHash: o.txHash,
    explorer: o.txHash ? "https://explorer.arc.io/tx/" + o.txHash : null,
    downloadCount: o.downloadCount,
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
    createdAt: o.createdAt.toISOString(),
  };
}

/** Handle and wallet for a signed-in account, or nulls. */
export async function kartIdentity(userId: string) {
  const [link] = await db.select().from(privyLinks)
    .where(eq(privyLinks.userId, userId)).limit(1);
  const [claim] = await db.select().from(vibeidClaims)
    .where(eq(vibeidClaims.userId, userId)).limit(1)
    .catch(() => [undefined]);
  const handle = (claim?.handle ?? link?.xUsername ?? null)?.toLowerCase() ?? null;
  const wallet = link?.embeddedWalletAddress ?? null;
  return { handle, wallet, isOwner: handle === KART_OWNER_HANDLE };
}

/**
 * Verify a Kart checkout tx on Arc mainnet: the same tx must
 * carry a USDC transfer of the seller net to the seller wallet
 * AND the 5 percent fee to the fee recipient. Anything less
 * does not unlock the download.
 */
export async function verifyKartTx(
  txHash: string, sellerWallet: string, netUsdc: string, feeUsdc: string,
) {
  const client = createPublicClient({
    chain: arc, transport: http("https://rpc.mainnet.arc.io"),
  });
  const receipt = await client
    .getTransactionReceipt({ hash: txHash as `0x${string}` })
    .catch(() => null);
  if (!receipt || receipt.status !== "success") return null;
  const needNet = BigInt(Math.round(Number(netUsdc) * 1_000_000));
  const needFee = BigInt(Math.round(Number(feeUsdc) * 1_000_000));
  let gotNet = BigInt(0);
  let gotFee = BigInt(0);
  let payer = "";
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== KART_USDC.toLowerCase()) continue;
    if (log.topics[0] !==
      "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef") continue;
    const to = "0x" + (log.topics[2] ?? "").slice(26);
    const from = "0x" + (log.topics[1] ?? "").slice(26);
    const value = BigInt(log.data);
    if (to.toLowerCase() === sellerWallet.toLowerCase()) {
      gotNet += value; payer = from;
    }
    if (to.toLowerCase() === KART_FEE_RECIPIENT.toLowerCase()) {
      gotFee += value;
    }
  }
  if (gotNet < needNet || gotFee < needFee) return null;
  const block = await client
    .getBlock({ blockNumber: receipt.blockNumber }).catch(() => null);
  return {
    payer,
    paidAt: block ? new Date(Number(block.timestamp) * 1000) : new Date(),
  };
}
