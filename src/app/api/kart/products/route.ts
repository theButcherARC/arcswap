import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { kartProducts } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  aiScanKartProduct, ensureKartTables, hashContent, kartIdentity,
  kartRatingMap, serializeProduct, KART_IDENTITY_ERROR,
  KART_CATEGORIES,
} from "@/lib/server/kart";
import { rateLimited } from "@/lib/server/rateLimit";
import { cleanText, validUsdcAmount } from "@/lib/server/v11";

/**
 * VibeKart products. Public list shows approved products only.
 * ?mine=1 shows the signed-in seller their own rows in every
 * state. ?review=1 is the owner manual review queue.
 * Creating a product never lists it: status starts at
 * pending_review (or draft), and only the owner approves.
 */
export async function GET(req: NextRequest) {
  await ensureKartTables();
  const mode = req.nextUrl.searchParams.get("mine")
    ? "mine"
    : req.nextUrl.searchParams.get("review")
      ? "review"
      : "public";
  if (mode === "public") {
    const rows = await db.select().from(kartProducts)
      .where(eq(kartProducts.status, "approved"))
      .orderBy(desc(kartProducts.createdAt)).limit(60);
    const ratings = await kartRatingMap(rows.map((r) => r.id));
    return NextResponse.json({
      products: rows.map((r) => serializeProduct(r, false, ratings.get(r.id))),
      feePercent: 5, cardLive: false,
    });
  }
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (mode === "review") {
    const me = await kartIdentity(session.appUserId);
    if (!me.isOwner) {
      return NextResponse.json({ error: "Review queue is owner only." }, { status: 403 });
    }
    const rows = await db.select().from(kartProducts)
      .orderBy(desc(kartProducts.createdAt)).limit(120);
    const ratings = await kartRatingMap(rows.map((r) => r.id));
    return NextResponse.json({
      isOwner: true,
      products: rows.map((r) => serializeProduct(r, true, ratings.get(r.id))),
    });
  }
  const rows = await db.select().from(kartProducts)
    .where(eq(kartProducts.sellerUserId, session.appUserId))
    .orderBy(desc(kartProducts.createdAt)).limit(60);
  const ratings = await kartRatingMap(rows.map((r) => r.id));
  return NextResponse.json({
    products: rows.map((r) => serializeProduct(r, true, ratings.get(r.id))),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("kart:" + session.appUserId, 10, 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many products this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const title = cleanText(body?.title, 120);
  const description = cleanText(body?.description, 2000);
  const category = cleanText(body?.category, 40);
  const license = cleanText(body?.license, 500);
  const refundPolicy = cleanText(body?.refundPolicy, 500);
  const previewText = cleanText(body?.previewText, 2000);
  const fileName = cleanText(body?.fileName, 120).replace(/[^\w.\- ]/g, "") || "delivery-link";
  const content = typeof body?.deliveryContent === "string"
    ? body.deliveryContent : "";
  const deliveryLink = cleanText(body?.deliveryLink, 1000);
  const price = body?.priceUsdc;
  if (title.length < 4) return bad("Give the product a clear title.");
  if (description.length < 40) {
    return bad("Describe exactly what the buyer gets, at least 40 characters.");
  }
  if (!(KART_CATEGORIES as readonly string[]).includes(category)) {
    return bad("Pick a category from the list.");
  }
  if (!validUsdcAmount(price, 1000) || price < 0.1) {
    return bad("Price must be between 0.10 and 1,000 USDC.");
  }
  if (license.length < 10) return bad("Write the license in plain words.");
  if (refundPolicy.length < 10) return bad("Write the refund policy in plain words.");
  if (!deliveryLink && content.trim().length < 20) {
    return bad("Add a Google Drive or Dropbox delivery link. Buyers get the link after paying.");
  }
  if (deliveryLink && !/^https:\/\/(drive\.google\.com|docs\.google\.com|www\.dropbox\.com|dropbox\.com|dl\.dropboxusercontent\.com)\//i.test(deliveryLink)) {
    return bad("Delivery link must be a Google Drive or Dropbox https link.");
  }
  if (Buffer.byteLength(content, "utf8") > 200_000) {
    return bad("Delivery content is capped at 200 KB in this first version.");
  }
  if (body?.rightsConfirmed !== true) {
    return bad("Confirm you own the rights to sell this product.");
  }
  await ensureKartTables();
  const me = await kartIdentity(session.appUserId);
  if (!me.canUseKart) return bad(KART_IDENTITY_ERROR);
  if (!me.wallet || !/^0x[0-9a-fA-F]{40}$/.test(me.wallet)) {
    return bad("Sign in with X or Google first so your VibeFlow wallet can receive sales.");
  }
  const fileHash = hashContent(deliveryLink || content);
  let status = body?.draft === true ? "draft" : "pending_review";
  let scanStatus: string | null = null;
  let scanNote: string | null = null;
  if (status === "pending_review") {
    const scan = await aiScanKartProduct({
      title, description, category, previewText,
      deliveryContent: content, fileHash, sellerUserId: session.appUserId,
      deliveryLink: deliveryLink || null,
    });
    scanStatus = scan.status; scanNote = scan.note;
    if (scan.status === "pass") status = "approved";
    if (scan.status === "reject") status = "rejected";
  }
  const id = randomUUID();
  const [row] = await db.insert(kartProducts).values({
    id,
    sellerUserId: session.appUserId,
    sellerHandle: me.handle,
    sellerWallet: me.wallet,
    title, description, category,
    priceUsdc: String(price),
    license, refundPolicy, previewText,
    fileName,
    fileType: fileName.toLowerCase().endsWith(".json")
      ? "application/json"
      : fileName.toLowerCase().endsWith(".csv")
        ? "text/csv"
        : "text/markdown",
    deliveryContent: content,
    deliveryLink: deliveryLink || null,
    fileHash,
    status,
    scanStatus, scanNote,
    scannedAt: scanStatus ? new Date() : null,
  }).returning();
  return NextResponse.json(
    { ok: true, product: serializeProduct(row, true) }, { status: 201 });
}

function bad(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}
