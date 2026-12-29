import { randomUUID } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { scheduledAutomation } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { ensureV11Tables, futureDate, validUsdcAmount } from "@/lib/server/v11";

/**
 * Scheduled automation policy (V1.1). Saving a policy does not
 * switch on automated execution: scheduled payments stay
 * sign-when-due until the execution rail is live and the owner
 * signs the enabling transaction themselves. The policy records
 * the limits, expiry and revoke switch that rail must obey.
 */
function serialize(r: typeof scheduledAutomation.$inferSelect) {
  const expired = r.status === "active" && r.expiresAt.getTime() <= Date.now();
  return {
    id: r.id, perRunCap: r.perRunCap, monthlyCap: r.monthlyCap,
    status: expired ? "expired" : r.status,
    expiresAt: r.expiresAt.toISOString(), createdAt: r.createdAt.toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureV11Tables();
  const rows = await db.select().from(scheduledAutomation)
    .where(eq(scheduledAutomation.ownerUserId, session.appUserId))
    .orderBy(desc(scheduledAutomation.createdAt)).limit(10);
  return NextResponse.json({ automatedExecutionLive: false, policies: rows.map(serialize) });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("sched-auto:" + session.appUserId, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many policy changes this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  if (!validUsdcAmount(body?.perRunCap, 10000) || !validUsdcAmount(body?.monthlyCap, 50000)) {
    return NextResponse.json({ error: "Per-run cap up to 10,000 and monthly cap up to 50,000 USDC, both above 0." }, { status: 400 });
  }
  if (body.monthlyCap < body.perRunCap) {
    return NextResponse.json({ error: "Monthly cap cannot be below the per-run cap." }, { status: 400 });
  }
  const expiresAt = futureDate(body?.expiresAt, 90);
  if (!expiresAt) {
    return NextResponse.json({ error: "Expiry must be in the future, within 90 days. Automation permission is never open-ended." }, { status: 400 });
  }
  await ensureV11Tables();
  // One live policy per owner: a new policy revokes the old one.
  await db.update(scheduledAutomation).set({ status: "revoked", updatedAt: new Date() })
    .where(and(eq(scheduledAutomation.ownerUserId, session.appUserId), eq(scheduledAutomation.status, "active")));
  const id = randomUUID();
  await db.insert(scheduledAutomation).values({
    id, ownerUserId: session.appUserId,
    perRunCap: String(body.perRunCap), monthlyCap: String(body.monthlyCap),
    status: "active", expiresAt,
  });
  return NextResponse.json({ ok: true, id, automatedExecutionLive: false });
}

export async function PATCH(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  const body = await req.json().catch(() => null);
  if (body?.action !== "revoke" || typeof body?.id !== "string") {
    return NextResponse.json({ error: "Only revoke is supported here." }, { status: 400 });
  }
  await ensureV11Tables();
  const updated = await db.update(scheduledAutomation)
    .set({ status: "revoked", updatedAt: new Date() })
    .where(and(
      eq(scheduledAutomation.id, body.id),
      eq(scheduledAutomation.ownerUserId, session.appUserId),
      eq(scheduledAutomation.status, "active"),
    ))
    .returning({ id: scheduledAutomation.id });
  if (updated.length === 0) {
    return NextResponse.json({ error: "Policy not found or already revoked." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, status: "revoked" });
}
