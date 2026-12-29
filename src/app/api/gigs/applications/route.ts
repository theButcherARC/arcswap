import { randomUUID } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { creatorApplications } from "@/lib/db/schema";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { cleanText, ensureV11Tables } from "@/lib/server/v11";

/**
 * Creator gig applications (V1.1). Apply-first by design: an
 * application is reviewed by a human, and no gig is listed or
 * promised here. One pending application per account.
 */
export async function GET(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  await ensureV11Tables();
  const rows = await db.select().from(creatorApplications)
    .where(eq(creatorApplications.ownerUserId, session.appUserId))
    .orderBy(desc(creatorApplications.createdAt)).limit(5);
  return NextResponse.json({
    gigsLive: false,
    applications: rows.map((r) => ({
      id: r.id, handle: r.handle, status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("gigs:" + session.appUserId, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const handle = cleanText(body?.handle, 31).replace(/^@/, "").toLowerCase();
  const pitch = cleanText(body?.pitch, 1000);
  if (!/^[a-z0-9_]{3,30}$/.test(handle)) {
    return NextResponse.json({ error: "Enter your VibeID handle, 3 to 30 letters, numbers or underscores." }, { status: 400 });
  }
  if (pitch.length < 40) {
    return NextResponse.json({ error: "Tell us what you make, in at least 40 characters." }, { status: 400 });
  }
  const links: string[] = Array.isArray(body?.links)
    ? body.links.filter((l: unknown) => typeof l === "string").slice(0, 3)
    : [];
  for (const l of links) {
    let ok = false;
    try { ok = new URL(l).protocol === "https:"; } catch { ok = false; }
    if (!ok || l.length > 300) {
      return NextResponse.json({ error: "Portfolio links must be https URLs." }, { status: 400 });
    }
  }
  await ensureV11Tables();
  const [pending] = await db.select({ id: creatorApplications.id }).from(creatorApplications)
    .where(and(eq(creatorApplications.ownerUserId, session.appUserId), eq(creatorApplications.status, "pending")))
    .limit(1);
  if (pending) {
    return NextResponse.json({ error: "You already have an application in review." }, { status: 409 });
  }
  const id = randomUUID();
  await db.insert(creatorApplications).values({
    id, ownerUserId: session.appUserId, handle, pitch,
    links: JSON.stringify(links), status: "pending",
  });
  return NextResponse.json({ ok: true, id, status: "pending", gigsLive: false });
}
