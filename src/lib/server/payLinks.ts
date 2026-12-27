import { randomBytes, randomUUID } from "crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { createPublicClient, formatUnits, http, parseAbiItem } from "viem";
import { arc } from "@/constants/chains";
import { db } from "@/lib/db";
import { payLinkEvents, payLinkPayments, payLinks } from "@/lib/db/schema";

let ready: Promise<void> | null = null;
export function ensurePayLinkTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS pay_links (
        id text PRIMARY KEY, slug text NOT NULL UNIQUE, "referenceCode" text NOT NULL UNIQUE,
        "ownerUserId" text NOT NULL, "freelancerName" text NOT NULL, handle text,
        "recipientWallet" text NOT NULL, "clientName" text, title text NOT NULL,
        description text NOT NULL, scope text, terms text, "invoiceNumber" text,
        amount text NOT NULL, fee text NOT NULL DEFAULT '0', status text NOT NULL DEFAULT 'active',
        "dueAt" timestamp, "expiresAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS pay_link_payments (
        id text PRIMARY KEY, "payLinkId" text NOT NULL, "txHash" text NOT NULL UNIQUE,
        "payerWallet" text NOT NULL, amount text NOT NULL, "chainId" integer NOT NULL,
        "blockNumber" text, "paidAt" timestamp NOT NULL DEFAULT now(),
        "createdAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS pay_link_events (
        id text PRIMARY KEY, "payLinkId" text NOT NULL, kind text NOT NULL, detail text,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newReferenceCode(): string {
  const b = randomBytes(6);
  return "VF-" + Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
}
export function newSlug(): string {
  return randomBytes(9).toString("base64url").toLowerCase();
}

export type PayLinkRow = typeof payLinks.$inferSelect;

export async function paymentsOf(linkId: string) {
  return db.select().from(payLinkPayments)
    .where(eq(payLinkPayments.payLinkId, linkId))
    .orderBy(asc(payLinkPayments.paidAt));
}
export async function eventsOf(linkId: string) {
  return db.select().from(payLinkEvents)
    .where(eq(payLinkEvents.payLinkId, linkId))
    .orderBy(desc(payLinkEvents.createdAt)).limit(50);
}
export async function addEvent(linkId: string, kind: string, detail?: string) {
  await db.insert(payLinkEvents).values({ id: randomUUID(), payLinkId: linkId, kind, detail: detail ?? null });
}

export function paidTotal(payments: { amount: string }[]): number {
  return payments.reduce((s, p) => s + Number(p.amount), 0);
}
export function effectiveStatus(link: PayLinkRow, paid: number): string {
  if (paid >= Number(link.amount) && Number(link.amount) > 0) return "paid";
  if (link.status === "paused") return "paused";
  if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) return "expired";
  if (paid > 0) return "partially_paid";
  return "active";
}

export async function serialize(link: PayLinkRow, owner: boolean) {
  const payments = await paymentsOf(link.id);
  const paid = paidTotal(payments);
  const total = Number(link.amount);
  return {
    id: owner ? link.id : undefined,
    slug: link.slug,
    referenceCode: link.referenceCode,
    freelancerName: link.freelancerName,
    handle: link.handle,
    recipientWallet: link.recipientWallet,
    clientName: owner ? link.clientName : undefined,
    title: link.title,
    description: link.description,
    scope: link.scope,
    terms: link.terms,
    invoiceNumber: link.invoiceNumber,
    amount: link.amount,
    fee: link.fee,
    totalDue: (total + Number(link.fee)).toFixed(6).replace(/\.?0+$/, ""),
    paidAmount: paid.toFixed(6).replace(/\.?0+$/, "") || "0",
    remaining: Math.max(0, total - paid).toFixed(6).replace(/\.?0+$/, "") || "0",
    status: effectiveStatus(link, paid),
    dueAt: link.dueAt,
    expiresAt: link.expiresAt,
    createdAt: link.createdAt,
    payments: payments.map((p) => ({
      txHash: p.txHash, payerWallet: p.payerWallet, amount: p.amount,
      chainId: p.chainId, paidAt: p.paidAt,
      explorer: "https://explorer.arc.io/tx/" + p.txHash,
    })),
    events: (await eventsOf(link.id)).map((e) => ({
      kind: e.kind, detail: e.detail, createdAt: e.createdAt,
    })),
  };
}

const TRANSFER = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);
const USDC = "0x3600000000000000000000000000000000000000";

/** Verify a payment tx on Arc mainnet. Returns the USDC transfer
 * to the link recipient, or null. A link is never marked paid on
 * a client claim, only on this check. */
export async function verifyPaymentTx(txHash: string, recipient: string) {
  const client = createPublicClient({ chain: arc, transport: http("https://rpc.mainnet.arc.io") });
  const receipt = await client.getTransactionReceipt({ hash: txHash as `0x${string}` }).catch(() => null);
  if (!receipt || receipt.status !== "success") return null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== USDC.toLowerCase()) continue;
    if (log.topics[0] !== "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef") continue;
    const to = "0x" + (log.topics[2] ?? "").slice(26);
    if (to.toLowerCase() !== recipient.toLowerCase()) continue;
    const from = "0x" + (log.topics[1] ?? "").slice(26);
    const value = BigInt(log.data);
    if (value <= BigInt(0)) continue;
    const block = await client.getBlock({ blockNumber: receipt.blockNumber }).catch(() => null);
    return {
      from, amount: formatUnits(value, 6),
      blockNumber: receipt.blockNumber.toString(),
      paidAt: block ? new Date(Number(block.timestamp) * 1000) : new Date(),
    };
  }
  return null;
}
export { TRANSFER };
