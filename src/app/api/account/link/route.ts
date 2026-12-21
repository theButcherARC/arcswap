import { randomUUID } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { account, privyLinks, user as userTable } from "@/lib/db/schema";
import { verifyPrivyToken } from "@/lib/server/appSession";
import {
  embeddedWalletOf,
  googleAccountOf,
  linkedAvatarOf,
  xAccountOf,
  type LinkedAccountLike,
} from "@/lib/access";
import { refreshStoredAvatar } from "@/lib/server/avatarRefresh";

/**
 * Account linking record (VibeWallet Phase C1).
 *
 * On Privy login the client posts here with its Privy token. The
 * server trusts only the verified token: the identity token carries
 * the linked accounts (X, Google, embedded wallet), so those fields
 * are stored from the token, never from the request body. With an
 * access token only (identity tokens not yet enabled in the Privy
 * dashboard) the mapping row is still created, with identity fields
 * left empty until an identity token arrives.
 *
 * First login creates the app user (Better Auth user table) unless a
 * legacy app user is provably the same person: the old Better Auth
 * Twitter provider recorded the X account subject, and a verified
 * Privy X link with the same subject is identity proof. Accounts are
 * never linked by matching email alone. A Google email that already
 * exists on another app user is recorded on the link row only; the
 * new app user gets a placeholder email until C2 collects a verified
 * one.
 */

// The privy_links table is created on first use so this feature ships
// without a manual migration step (same pattern as square_posts).
let tableReady: Promise<void> | null = null;
function ensureLinksTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS privy_links (
          id text PRIMARY KEY,
          "privyUserId" text NOT NULL UNIQUE,
          "userId" text NOT NULL,
          "embeddedWalletAddress" text,
          "xSubject" text,
          "xUsername" text,
          "googleSubject" text,
          "googleEmail" text,
          "createdAt" timestamp NOT NULL DEFAULT now(),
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

function placeholderEmail(privyUserId: string): string {
  const safe = privyUserId.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  // .invalid is a reserved TLD: this address can never receive mail
  // and is replaced when C2 collects a verified email.
  return "privy-" + safe + "@no-email.invalid";
}

export async function POST(req: NextRequest) {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });
  }
  const claims = await verifyPrivyToken(authorization.slice(7).trim());
  if (!claims) {
    return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });
  }

  let linkedAccounts: LinkedAccountLike[] | null = null;
  if (claims.linked_accounts) {
    try {
      const parsed = JSON.parse(claims.linked_accounts) as unknown;
      if (Array.isArray(parsed)) {
        linkedAccounts = parsed as LinkedAccountLike[];
      }
    } catch {
      linkedAccounts = null;
    }
  }
  const identityVerified = linkedAccounts !== null;
  const userLike = { linkedAccounts: linkedAccounts ?? [] };
  const x = xAccountOf(userLike);
  const google = googleAccountOf(userLike);
  const embeddedWalletAddress = embeddedWalletOf(userLike);

  try {
    await ensureLinksTable();

    const [existing] = await db
      .select()
      .from(privyLinks)
      .where(eq(privyLinks.privyUserId, claims.sub))
      .limit(1);

    if (existing) {
      if (identityVerified) {
        await db
          .update(privyLinks)
          .set({
            embeddedWalletAddress:
              embeddedWalletAddress ?? existing.embeddedWalletAddress,
            xSubject: x?.subject ?? existing.xSubject,
            xUsername: x?.username ?? existing.xUsername,
            googleSubject: google?.subject ?? existing.googleSubject,
            googleEmail: google?.email ?? existing.googleEmail,
            updatedAt: new Date(),
          })
          .where(eq(privyLinks.id, existing.id));
        // Heal the stored avatar from the verified token on every
        // login: a changed X picture replaces the stale URL, and a
        // dead stored URL is cleared instead of persisting.
        const [appUser] = await db
          .select({ image: userTable.image })
          .from(userTable)
          .where(eq(userTable.id, existing.userId))
          .limit(1);
        await refreshStoredAvatar({
          userId: existing.userId,
          storedImage: appUser?.image,
          linkedAccounts,
        });
      }
      return NextResponse.json({
        appUserId: existing.userId,
        identityVerified,
      });
    }

    // Legacy match by X subject only, from the verified identity
    // token. Never by email.
    let appUserId: string | null = null;
    if (identityVerified && x?.subject) {
      const [legacy] = await db
        .select({ userId: account.userId })
        .from(account)
        .where(
          and(
            eq(account.providerId, "twitter"),
            eq(account.accountId, x.subject),
          ),
        )
        .limit(1);
      appUserId = legacy?.userId ?? null;
    }

    if (!appUserId) {
      appUserId = randomUUID();
      let email = placeholderEmail(claims.sub);
      if (identityVerified && google?.email) {
        const [emailTaken] = await db
          .select({ id: userTable.id })
          .from(userTable)
          .where(eq(userTable.email, google.email))
          .limit(1);
        if (!emailTaken) email = google.email;
      }
      const name =
        (identityVerified && (x?.name || google?.name)) || "VibeFlow user";
      await db.insert(userTable).values({
        id: appUserId,
        name,
        email,
        emailVerified: false,
        username: identityVerified ? (x?.username ?? null) : null,
        image: identityVerified ? linkedAvatarOf(userLike) : null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    await db.insert(privyLinks).values({
      id: randomUUID(),
      privyUserId: claims.sub,
      userId: appUserId,
      embeddedWalletAddress: identityVerified ? embeddedWalletAddress : null,
      xSubject: identityVerified ? (x?.subject ?? null) : null,
      xUsername: identityVerified ? (x?.username ?? null) : null,
      googleSubject: identityVerified ? (google?.subject ?? null) : null,
      googleEmail: identityVerified ? (google?.email ?? null) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (identityVerified) {
      const [appUser] = await db
        .select({ image: userTable.image })
        .from(userTable)
        .where(eq(userTable.id, appUserId))
        .limit(1);
      await refreshStoredAvatar({
        userId: appUserId,
        storedImage: appUser?.image,
        linkedAccounts,
      });
    }

    return NextResponse.json({ appUserId, identityVerified });
  } catch {
    return NextResponse.json(
      { error: "Account linking unavailable right now" },
      { status: 502 },
    );
  }
}
