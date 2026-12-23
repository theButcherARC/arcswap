import { db } from "@/lib/db";
import { socialProfiles, squarePosts } from "@/lib/db/schema";
import { desc, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyMessage } from "viem";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";

// The square_posts table is created on first use so this feature ships
// without a manual migration step. Column names are quoted to match the
// camelCase convention Drizzle uses everywhere else in this schema.
let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS square_posts (
          id text PRIMARY KEY,
          "walletAddress" text NOT NULL,
          handle text,
          content text NOT NULL,
          "createdAt" timestamp NOT NULL DEFAULT now()
        )`,
      )
      .then(() => undefined)
      .catch((e) => {
        tableReady = null;
        throw e;
      });
  }
  return tableReady;
}

const MAX_CONTENT = 500;
const SIGN_WINDOW_MS = 10 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session, resolved by requireAppSession.
  const session = await requireAppSession(req);
  if (!session) return unauthorized();
  try {
    await ensureTable();
    const rows = await db
      .select({
        id: squarePosts.id,
        walletAddress: squarePosts.walletAddress,
        handle: squarePosts.handle,
        content: squarePosts.content,
        createdAt: squarePosts.createdAt,
      })
      .from(squarePosts)
      .orderBy(desc(squarePosts.createdAt))
      .limit(50);
    return NextResponse.json({ posts: rows });
  } catch {
    return NextResponse.json(
      { error: "Feed unavailable right now" },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session, resolved by requireAppSession.
  const session = await requireAppSession(req);
  if (!session) return unauthorized();
  try {
    const body = await req.json().catch(() => null);
    if (!isRecord(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    // Type-check before any trim or regex: a non-string field is
    // a bad request (400), never a server error.
    if (
      (body.address !== undefined && typeof body.address !== "string") ||
      (body.content !== undefined && typeof body.content !== "string") ||
      (body.signature !== undefined && typeof body.signature !== "string") ||
      (body.timestamp !== undefined &&
        (typeof body.timestamp !== "number" ||
          !Number.isFinite(body.timestamp)))
    ) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const address: string = typeof body.address === "string" ? body.address : "";
    const content: string =
      typeof body.content === "string" ? body.content.trim() : "";
    const signature: string =
      typeof body.signature === "string" ? body.signature : "";
    const timestamp: number =
      typeof body.timestamp === "number" ? body.timestamp : 0;

    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
    }
    if (!content || content.length > MAX_CONTENT) {
      return NextResponse.json(
        { error: "Post must be between 1 and 500 characters" },
        { status: 400 },
      );
    }
    if (!timestamp || Math.abs(Date.now() - timestamp) > SIGN_WINDOW_MS) {
      return NextResponse.json(
        { error: "Signature expired, please try again" },
        { status: 400 },
      );
    }

    const message = "VibeSquare post\n" + timestamp + "\n" + content;
    const valid = await verifyMessage({
      address: address as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    }).catch(() => false);
    if (!valid) {
      return NextResponse.json({ error: "Signature check failed" }, { status: 401 });
    }

    await ensureTable();
    // If this wallet has a linked VibeID (social profile), show its handle.
    const [profile] = await db
      .select({ username: socialProfiles.username })
      .from(socialProfiles)
      .where(
        sql`lower(${socialProfiles.walletAddress}) = ${address.toLowerCase()}`,
      )
      .limit(1);

    const post = {
      id: randomUUID(),
      walletAddress: address,
      handle: profile?.username ?? null,
      content,
      createdAt: new Date(),
    };
    await db.insert(squarePosts).values(post);
    return NextResponse.json({ post });
  } catch {
    return NextResponse.json({ error: "Could not post right now" }, { status: 502 });
  }
}
