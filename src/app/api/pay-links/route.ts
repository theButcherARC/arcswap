import { randomUUID } from "crypto";
import { desc, eq, gte, and } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payLinks, privyLinks, user, vibeidClaims } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import {
  addEvent, ensurePayLinkTables, newReferenceCode, newSlug, serialize,
} from "@/lib/server/payLinks";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function str(v: unknown, max: number): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
}
function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    await ensurePayLinkTables();
    const rows = await db.select().from(payLinks)
      .where(eq(payLinks.ownerUserId, session.appUserId))
      .orderBy(desc(payLinks.createdAt)).limit(100);
    const links = [];
    for (const r of rows) links.push(await serialize(r, true));
    return NextResponse.json({ links });
  } catch {
    return NextResponse.json({ error: "Payment links unavailable right now" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return bad("Invalid request body");
    const title = str(body.title, 120);
    const description = str(body.description, 600);
    const amountRaw = typeof body.amount === "string" ? body.amount.trim() : "";
    if (!title) return bad("Give the link a title");
    if (!description) return bad("Describe the work in up to 600 characters");
    if (!/^\d+(\.\d{1,6})?$/.test(amountRaw)) return bad("Amount must be a USDC number");
    const amount = Number(amountRaw);
    if (!(amount > 0) || amount > 1000000) return bad("Amount must be more than 0 and up to 1,000,000 USDC");
    const scope = str(body.scope, 600);
    const terms = str(body.terms, 600);
    const clientName = str(body.clientName, 80);
    const invoiceNumber = str(body.invoiceNumber, 40);
    let dueAt: Date | null = null;
    let expiresAt: Date | null = null;
    if (body.dueAt !== undefined && body.dueAt !== null && body.dueAt !== "") {
      if (typeof body.dueAt !== "string") return bad("Invalid due date");
      dueAt = new Date(body.dueAt);
      if (Number.isNaN(dueAt.getTime())) return bad("Invalid due date");
    }
    if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
      if (typeof body.expiresAt !== "string") return bad("Invalid expiry date");
      expiresAt = new Date(body.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
        return bad("Expiry must be in the future");
      }
    }
    await ensurePayLinkTables();
    // Rate limit: 30 links per account per hour.
    const hourAgo = new Date(Date.now() - 3600_000);
    const recent = await db.select({ id: payLinks.id }).from(payLinks)
      .where(and(eq(payLinks.ownerUserId, session.appUserId), gte(payLinks.createdAt, hourAgo)));
    if (recent.length >= 30) {
      return NextResponse.json({ error: "Too many links this hour, try later" }, { status: 429 });
    }
    const [linkRow] = await db.select().from(privyLinks)
      .where(eq(privyLinks.userId, session.appUserId)).limit(1);
    const wallet = linkRow?.embeddedWalletAddress;
    if (!wallet || !/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
      return bad("Sign in with X or Google first so your VibeFlow wallet can receive this payment");
    }
    const [claim] = await db.select().from(vibeidClaims)
      .where(eq(vibeidClaims.userId, session.appUserId)).limit(1);
    const [me] = await db.select({ name: user.name }).from(user)
      .where(eq(user.id, session.appUserId)).limit(1);
    const id = randomUUID();
    const [row] = await db.insert(payLinks).values({
      id, slug: newSlug(), referenceCode: newReferenceCode(),
      ownerUserId: session.appUserId,
      freelancerName: me?.name || (claim?.handle ? "@" + claim.handle : "VibeFlow freelancer"),
      handle: claim?.handle ?? linkRow?.xUsername ?? null,
      recipientWallet: wallet, clientName, title, description, scope, terms,
      invoiceNumber, amount: amountRaw, fee: "0", status: "active", dueAt, expiresAt,
    }).returning();
    await addEvent(id, "created", "Link created");
    return NextResponse.json({ link: await serialize(row, true) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not create the link, try again" }, { status: 502 });
  }
}
