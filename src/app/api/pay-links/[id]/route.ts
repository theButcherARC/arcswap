import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payLinks } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { addEvent, ensurePayLinkTables, serialize } from "@/lib/server/payLinks";

/** Owner-only link actions: pause, resume, renew expiry. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    await ensurePayLinkTables();
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const action = body && typeof body.action === "string" ? body.action : "";
    if (!["pause", "resume", "renew"].includes(action)) {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
    const [row] = await db.select().from(payLinks)
      .where(and(eq(payLinks.id, params.id), eq(payLinks.ownerUserId, session.appUserId)))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Link not found" }, { status: 404 });
    let patch: Partial<typeof payLinks.$inferInsert> = { updatedAt: new Date() };
    let detail = "";
    if (action === "pause") { patch.status = "paused"; detail = "Link paused by freelancer"; }
    if (action === "resume") { patch.status = "active"; detail = "Link resumed"; }
    if (action === "renew") {
      const days = body && typeof body.days === "number" ? body.days : 30;
      if (!Number.isFinite(days) || days < 1 || days > 365) {
        return NextResponse.json({ error: "Renewal must be 1 to 365 days" }, { status: 400 });
      }
      patch.status = "active";
      patch.expiresAt = new Date(Date.now() + days * 86400_000);
      detail = "Link renewed for " + days + " days, same amount and details";
    }
    const [updated] = await db.update(payLinks).set(patch)
      .where(and(eq(payLinks.id, params.id), eq(payLinks.ownerUserId, session.appUserId)))
      .returning();
    await addEvent(params.id, action, detail);
    return NextResponse.json({ link: await serialize(updated, true) });
  } catch {
    return NextResponse.json({ error: "Could not update the link" }, { status: 502 });
  }
}
