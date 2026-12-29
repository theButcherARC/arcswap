import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { scheduledAutomation } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { ensureV11Tables, validUsdcAmount } from "@/lib/server/v11";

/**
 * Agent rails guard (V1.1). Dry-run only: an agent or a user can
 * ask whether a proposed payment would pass the owner's saved
 * automation policy. This route never signs, never sends, and
 * holds no key. Execution stays with the owner signing, until a
 * reviewed rail exists and the owner enables it themselves.
 */
const HARD_PER_RUN_CAP = 10000;

export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureV11Tables();
  const [policy] = await db.select().from(scheduledAutomation)
    .where(eq(scheduledAutomation.ownerUserId, session.appUserId))
    .orderBy(desc(scheduledAutomation.createdAt)).limit(1);
  return NextResponse.json({
    executionLive: false,
    mode: "dry-run guard only, no signing, no sending",
    hardPerRunCapUsdc: HARD_PER_RUN_CAP,
    policy: policy ? {
      status: policy.status === "active" && policy.expiresAt.getTime() <= Date.now() ? "expired" : policy.status,
      perRunCap: policy.perRunCap, monthlyCap: policy.monthlyCap,
      expiresAt: policy.expiresAt.toISOString(),
    } : null,
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("agent-rails:" + session.appUserId, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many checks this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const reasons: string[] = [];
  if (typeof body?.recipient !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(body.recipient)) {
    reasons.push("Recipient must be a valid wallet address.");
  }
  if (!validUsdcAmount(body?.amount, HARD_PER_RUN_CAP)) {
    reasons.push("Amount must be above 0 and at most " + HARD_PER_RUN_CAP + " USDC per run.");
  }
  await ensureV11Tables();
  const [policy] = await db.select().from(scheduledAutomation)
    .where(eq(scheduledAutomation.ownerUserId, session.appUserId))
    .orderBy(desc(scheduledAutomation.createdAt)).limit(1);
  if (!policy || policy.status !== "active") {
    reasons.push("No active automation policy. Save one on the Scheduled page first.");
  } else if (policy.expiresAt.getTime() <= Date.now()) {
    reasons.push("Automation policy has expired. Save a new one with a fresh expiry.");
  } else if (validUsdcAmount(body?.amount, HARD_PER_RUN_CAP) && body.amount > Number(policy.perRunCap)) {
    reasons.push("Amount is above your per-run cap of " + policy.perRunCap + " USDC.");
  }
  return NextResponse.json({
    allowed: reasons.length === 0,
    reasons,
    executionLive: false,
    note: "Dry-run verdict only. Nothing was signed or sent. The owner still signs every payment.",
  });
}
