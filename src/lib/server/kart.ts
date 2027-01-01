import { createHash } from "crypto";
import { eq, sql } from "drizzle-orm";
import { createPublicClient, formatUnits, http } from "viem";
import { arc } from "@/constants/chains";
import { db } from "@/lib/db";
import { kartOrders, kartProducts, kartReviews, privyLinks, vibeidClaims } from "@/lib/db/schema";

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
      await db.execute(sql`ALTER TABLE kart_products
        ADD COLUMN IF NOT EXISTS "deliveryLink" text,
        ADD COLUMN IF NOT EXISTS "scanStatus" text,
        ADD COLUMN IF NOT EXISTS "scanNote" text,
        ADD COLUMN IF NOT EXISTS "scannedAt" timestamp`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS kart_reviews (
        id text PRIMARY KEY, "productId" text NOT NULL,
        "buyerUserId" text NOT NULL, "buyerHandle" text,
        rating integer NOT NULL, comment text NOT NULL DEFAULT '',
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS
        kart_reviews_product_buyer ON kart_reviews ("productId", "buyerUserId")`);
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
export function serializeProduct(p: KartProductRow, owner = false, rating?: { avg: number; count: number }) {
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
    deliveryType: p.deliveryLink ? "link" : "file",
    fileHash: p.fileHash,
    sellerHandle: p.sellerHandle,
    sellerWallet: p.sellerWallet,
    status: p.status,
    reviewNote: owner ? p.reviewNote : undefined,
    scanStatus: owner ? p.scanStatus : undefined,
    scanNote: owner ? p.scanNote : undefined,
    scannedAt: owner && p.scannedAt ? p.scannedAt.toISOString() : undefined,
    ratingAvg: rating && rating.count ? Math.round(rating.avg * 10) / 10 : null,
    ratingCount: rating ? rating.count : 0,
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
  const hasX = Boolean(link?.xUsername);
  const hasVibeId = Boolean(claim?.handle);
  return {
    handle, wallet, isOwner: handle === KART_OWNER_HANDLE,
    hasX, hasVibeId, canUseKart: hasX && hasVibeId,
  };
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

export type KartReviewRow = typeof kartReviews.$inferSelect;
export function serializeReview(r: KartReviewRow) {
  return { id: r.id, rating: r.rating, comment: r.comment,
    buyerHandle: r.buyerHandle, createdAt: r.createdAt.toISOString() };
}
/** Rating summary per product id, one query for a list. */
export async function kartRatingMap(productIds: string[]) {
  const map = new Map<string, { avg: number; count: number }>();
  if (!productIds.length) return map;
  const rows = await db.select().from(kartReviews)
    .where(sql`${kartReviews.productId} IN (${sql.join(productIds.map((i) => sql`${i}`), sql`, `)})`)
    .catch(() => [] as KartReviewRow[]);
  for (const r of rows) {
    const cur = map.get(r.productId) ?? { avg: 0, count: 0 };
    cur.avg = (cur.avg * cur.count + r.rating) / (cur.count + 1);
    cur.count += 1; map.set(r.productId, cur);
  }
  return map;
}

export interface KartScanInput {
  title: string; description: string; category: string;
  previewText: string; deliveryContent: string; fileHash: string;
  deliveryLink?: string | null;
  sellerUserId: string;
}
/**
 * Basic AI scan before listing (Haroon 2027-01-01: auto approve,
 * no rola). Deterministic checks first, then the existing Groq
 * route key for a small classification. Pass means auto list.
 * Flag means owner queue. This is a basic scan, NOT a copyright
 * or quality guarantee; buyer ratings carry the rest, and the
 * owner can take any product down from the admin dashboard.
 */
const KART_LINK_HOSTS = new Set([
  "drive.google.com", "docs.google.com", "dropbox.com",
  "www.dropbox.com", "dl.dropboxusercontent.com",
]);
/** Link must open publicly and show what it is. Band ya ghalat
 *  link reject hota hai, queue mai nahi jata. */
export async function checkDeliveryLink(
  link: string,
): Promise<{ ok: boolean; note: string; evidence: string }> {
  let url: URL;
  try { url = new URL(link); } catch {
    return { ok: false, note: "Delivery link is not a valid link. Use a Google Drive or Dropbox share link.", evidence: "" };
  }
  if (url.protocol !== "https:" || !KART_LINK_HOSTS.has(url.hostname.toLowerCase())) {
    return { ok: false, note: "Delivery link must be a Google Drive or Dropbox https link.", evidence: "" };
  }
  try {
    const res = await fetch(url.toString(), {
      redirect: "follow",
      headers: { "User-Agent": "VibeFlowKartScan/1.0", Range: "bytes=0-65535" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok && res.status !== 206) {
      return { ok: false, note: "Delivery link does not open (status " + res.status + "). Share it as anyone with the link, then try again.", evidence: "" };
    }
    const type = res.headers.get("content-type") ?? "";
    const disposition = res.headers.get("content-disposition") ?? "";
    const finalUrl = res.url;
    let text = "";
    if (/text|html|json|markdown|csv/.test(type)) {
      text = (await res.text().catch(() => "")).slice(0, 20000);
    }
    if (/sign in|request access|you need access|accounts\.google\.com/i.test(text.slice(0, 4000)) && /accounts\.google|ServiceLogin/.test(finalUrl + text.slice(0, 2000))) {
      return { ok: false, note: "Delivery link asks for sign in or access. Share it as anyone with the link, then try again.", evidence: "" };
    }
    const title = text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? "";
    const clean = text.replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const evidence = [title, disposition, finalUrl, type, clean.slice(0, 3000)]
      .filter(Boolean).join(" | ");
    if (!title && !disposition && clean.length < 20 && !/zip|pdf|octet/.test(type)) {
      return { ok: false, note: "Delivery link opens but shows nothing we can check. Use a share link that shows the file name.", evidence };
    }
    return { ok: true, note: "link opens", evidence };
  } catch {
    return { ok: false, note: "Delivery link could not be opened. Check the link and sharing, then try again.", evidence: "" };
  }
}

export async function aiScanKartProduct(
  input: KartScanInput,
): Promise<{ status: "pass" | "flag" | "reject"; note: string }> {
  const flags: string[] = [];
  let content = input.deliveryContent.trim();
  let linkEvidence = "";
  if (input.deliveryLink) {
    const checked = await checkDeliveryLink(input.deliveryLink);
    if (!checked.ok) return { status: "reject", note: checked.note };
    linkEvidence = checked.evidence;
    if (!content) content = checked.evidence;
  }
  const words = content.split(/\s+/).filter(Boolean).length;
  if (!input.deliveryLink && words < 30) flags.push("delivery file looks too thin, " + words + " words");
  if (/lorem ipsum|todo:|placeholder|coming soon|sample text/i.test(content)) {
    flags.push("placeholder text in delivery file");
  }
  if (/seed phrase|private key|send .* to unlock|double your|guaranteed profit/i.test(content + " " + input.description)) {
    flags.push("scam pattern words found");
  }
  const dup = await db.select({ id: kartProducts.id }).from(kartProducts)
    .where(sql`${kartProducts.fileHash} = ${input.fileHash}
      AND ${kartProducts.sellerUserId} <> ${input.sellerUserId}
      AND ${kartProducts.status} = 'approved'`).limit(1).catch(() => []);
  if (dup.length) flags.push("same file already listed by another seller");
  if (flags.length) return { status: "flag", note: flags.join("; ") };

  const system = "You scan a digital product listing for a small marketplace. Reply ONLY JSON: {\"verdict\":\"pass\"|\"flag\",\"reasons\":[\"short\"]}. Flag if: delivery content looks copied from a known paid course or book, empty or filler, scam, or description promises far more than content delivers. Pass normal original skills, prompt packs, templates, guides. You cannot verify copyright ownership, only obvious signs.";
  const userText = "Title: " + input.title + "\nCategory: " + input.category + "\nDescription: " + input.description.slice(0, 1200) + "\nPreview: " + input.previewText.slice(0, 600) + "\n" + (input.deliveryLink ? "Delivery link evidence (page title, file name, text start): " + linkEvidence.slice(0, 4000) + "\nFlag if this evidence does not match the title and description, or shows a different product." : "Delivery content start:\n" + content.slice(0, 6000));
  const raw = await kartAiClassify(system, userText);
  if (raw === null) {
    return { status: "flag", note: "AI scan unavailable, owner check needed" };
  }
  try {
    const parsed = JSON.parse(raw.replace(/```json/gi, "").replace(/```/g, "").trim());
    const reasons = Array.isArray(parsed?.reasons)
      ? parsed.reasons.map((r: unknown) => String(r).slice(0, 120)).slice(0, 3) : [];
    if (parsed?.verdict === "pass") {
      return { status: "pass", note: "AI basic scan pass" + (reasons.length ? ": " + reasons.join("; ") : "") };
    }
    return { status: "flag", note: "AI scan flag: " + (reasons.join("; ") || "owner check needed") };
  } catch {
    return { status: "flag", note: "AI scan failed, owner check needed" };
  }
}

export const KART_IDENTITY_ERROR =
  "VibeKart needs your VibeID and X login. Connect X and claim your VibeID first, then sell or buy here.";

/**
 * AI classification for the scan. Google Gemini first when its
 * key is in the server env (GOOGLE_GEMINI_API_KEY or
 * GEMINI_API_KEY, set in Vercel, never in code or chat), Groq
 * fallback after. Null means no AI available, scan flags for
 * owner check instead of auto listing.
 */
async function kartAiClassify(system: string, userText: string): Promise<string | null> {
  const geminiKey = process.env.GOOGLE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ parts: [{ text: userText }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 300 },
          }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const text = data?.candidates?.[0]?.content?.parts
          ?.map((part: { text?: string }) => part.text ?? "").join("");
        if (text) return text;
      }
    } catch { /* fall through to Groq */ }
  }
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + groqKey },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b", temperature: 0, max_tokens: 300,
        messages: [
          { role: "system", content: system },
          { role: "user", content: userText },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return String(data?.choices?.[0]?.message?.content ?? "") || null;
  } catch {
    return null;
  }
}
