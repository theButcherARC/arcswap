import { db } from "@/lib/db";
import { userProfiles } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { NextRequest, NextResponse } from "next/server";

// The user_profiles table is created on first use so this feature ships
// without a manual migration step (same pattern as square_posts).
let tableReady: Promise<void> | null = null;
function ensureProfilesTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS user_profiles (
          "userId" text PRIMARY KEY,
          "displayName" text,
          bio text,
          telegram text,
          "updatedAt" timestamp NOT NULL DEFAULT now()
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

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    await ensureProfilesTable();
    const [row] = await db
      .select({
        displayName: userProfiles.displayName,
        bio: userProfiles.bio,
        telegram: userProfiles.telegram,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, session.appUserId))
      .limit(1);
    return NextResponse.json({
      displayName: row?.displayName ?? "",
      bio: row?.bio ?? "",
      telegram: row?.telegram ?? "",
    });
  } catch {
    return NextResponse.json({ error: "Profile unavailable right now" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  // Wall (Phase C1): trusts the Privy session or the Better Auth
  // account session; account data is keyed by the resolved app user.
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  try {
    const body = await req.json().catch(() => null);
    if (!isRecord(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    // Type-check before any trim: a non-string field is a bad
    // request (400), never a server error or a silently cleared
    // field.
    if (
      (body.displayName !== undefined &&
        typeof body.displayName !== "string") ||
      (body.bio !== undefined && typeof body.bio !== "string") ||
      (body.telegram !== undefined && typeof body.telegram !== "string")
    ) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const displayName = clean(body.displayName, 50);
    const bio = clean(body.bio, 160);
    // No length slice before validating: a handle over 32 chars
    // must reject, not silently truncate into a different one.
    // Empty stays allowed so the field can be cleared.
    const telegram = (
      typeof body.telegram === "string" ? body.telegram.trim() : ""
    )
      .replace(/^https?:\/\/t\.me\//i, "")
      .replace(/^@/, "");
    if (telegram && !/^[A-Za-z0-9_]{3,32}$/.test(telegram)) {
      return NextResponse.json(
        {
          error:
            "Telegram handle must be 3 to 32 letters, numbers or underscores.",
        },
        { status: 400 },
      );
    }
    await ensureProfilesTable();
    const values = {
      userId: session.appUserId,
      displayName: displayName || null,
      bio: bio || null,
      telegram: telegram || null,
      updatedAt: new Date(),
    };
    await db
      .insert(userProfiles)
      .values(values)
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          displayName: values.displayName,
          bio: values.bio,
          telegram: values.telegram,
          updatedAt: values.updatedAt,
        },
      });
    return NextResponse.json({ ok: true, displayName, bio, telegram });
  } catch {
    return NextResponse.json({ error: "Could not save profile right now" }, { status: 502 });
  }
}
