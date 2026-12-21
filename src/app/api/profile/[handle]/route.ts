import { db } from "@/lib/db";
import { socialProfiles, user as userTable, userProfiles } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { cachedClaimsForUser, userIdForClaimedHandle } from "@/lib/server/vibeIdClaim";
import { arc } from "@/constants/chains";

// Public by design (Phase C1 wall exception): public profile lookup
// by X handle (the VibeID), for the signed-out /u page. Returns only what the
// public profile page shows: name, photo, bio, telegram, the claimed
// VibeID handle and the linked wallet, never email or session data.
export async function GET(
  _req: NextRequest,
  { params }: { params: { handle: string } },
) {
  const handle = (params.handle ?? "").replace(/^@/, "").trim().toLowerCase();
  if (!/^[a-z0-9_]{1,30}$/.test(handle)) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  try {
    const [u] = await db
      .select({
        id: userTable.id,
        username: userTable.username,
        name: userTable.name,
        image: userTable.image,
      })
      .from(userTable)
      .where(sql`lower(${userTable.username}) = ${handle}`)
      .limit(1);
    let owner = u;
    if (!owner) {
      // The claimed VibeID handle also opens the public profile,
      // even when it differs from the X username.
      const claimedUserId = await userIdForClaimedHandle(handle).catch(
        () => null,
      );
      if (claimedUserId) {
        const [byClaim] = await db
          .select({
            id: userTable.id,
            username: userTable.username,
            name: userTable.name,
            image: userTable.image,
          })
          .from(userTable)
          .where(eq(userTable.id, claimedUserId))
          .limit(1);
        owner = byClaim;
      }
    }
    if (!owner) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // user_profiles may not exist until the owner first saves; the catch
    // below then simply yields no extras and the X data carries the page.
    const [extras] = await db
      .select({
        displayName: userProfiles.displayName,
        bio: userProfiles.bio,
        telegram: userProfiles.telegram,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, owner.id))
      .limit(1)
      .catch(() => []);

    const [link] = await db
      .select({ walletAddress: socialProfiles.walletAddress, verified: socialProfiles.verified })
      .from(socialProfiles)
      .where(sql`lower(${socialProfiles.username}) = ${handle}`)
      .limit(1);

    return NextResponse.json({
      username: owner.username,
      name: extras?.displayName || owner.name || "",
      image: owner.image ?? "",
      claimedHandle:
        (await cachedClaimsForUser(owner.id).catch(() => [])).find(
          (c) => c.chainId === arc.id,
        )?.handle ?? "",
      bio: extras?.bio ?? "",
      telegram: extras?.telegram ?? "",
      walletAddress: link?.walletAddress ?? "",
      verified: link?.verified ?? false,
    });
  } catch {
    return NextResponse.json({ error: "Profile unavailable right now" }, { status: 502 });
  }
}
