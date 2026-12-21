import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/schema";
import { linkedAvatarOf, type LinkedAccountLike } from "@/lib/access";

/**
 * Avatar refresh from the verified Privy session (2026-12-21).
 *
 * Root cause this fixes: the stored X avatar URL goes stale when
 * the X picture changes (the old file 404s), and the only refresh
 * path called the X API with the legacy Better Auth Twitter token.
 * That provider is retired and its token expires, so the dead URL
 * persisted forever and every surface fell back to initials.
 *
 * The verified Privy identity token already carries the current X
 * profile_picture_url on the twitter_oauth linked account. On any
 * authenticated session that reaches here, that picture (Google as
 * fallback) replaces the stored one when it changed. A stored URL
 * that is definitely dead (404 or 410 from a known avatar host) is
 * cleared, never kept, so initials show until a live picture
 * arrives instead of a dead link being served as the profile image.
 */

// Only these hosts are probed. Anything else is accepted as stored
// without a server-side fetch, so this never becomes an open fetch
// of an arbitrary URL from the database.
const PROBED_HOSTS = new Set(["pbs.twimg.com"]);
const PROBED_SUFFIXES = [".googleusercontent.com"];

const probeCache = new Map<string, { alive: boolean; at: number }>();
const PROBE_TTL_MS = 10 * 60 * 1000;

/**
 * True unless the URL is definitely dead. Only a 404 or 410 from a
 * probed host counts as dead; network trouble or any other status
 * keeps the URL, because a flaky probe must not erase a good
 * picture. Results are cached per URL so repeat loads stay fast.
 */
async function isAlive(url: string): Promise<boolean> {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    host = parsed.hostname;
  } catch {
    return false;
  }
  const probed =
    PROBED_HOSTS.has(host) ||
    PROBED_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (!probed) return true;

  const cached = probeCache.get(url);
  if (cached && Date.now() - cached.at < PROBE_TTL_MS) return cached.alive;

  let alive = true;
  try {
    const res = await fetch(url, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404 || res.status === 410) alive = false;
  } catch {
    alive = true;
  }
  probeCache.set(url, { alive, at: Date.now() });
  return alive;
}

/**
 * Reconcile the stored profile image with the verified linked
 * accounts and return the image to serve (empty string for none,
 * which renders initials). Best effort: a database failure returns
 * the freshest known value instead of failing the caller.
 */
export async function refreshStoredAvatar(args: {
  userId: string;
  storedImage: string | null | undefined;
  linkedAccounts: LinkedAccountLike[] | null;
}): Promise<string> {
  const stored = args.storedImage?.trim() || null;
  const fresh = args.linkedAccounts
    ? linkedAvatarOf({ linkedAccounts: args.linkedAccounts })
    : null;

  try {
    if (fresh && fresh !== stored) {
      if (await isAlive(fresh)) {
        await db
          .update(userTable)
          .set({ image: fresh, updatedAt: new Date() })
          .where(eq(userTable.id, args.userId));
        return fresh;
      }
      // The provider itself handed back a dead URL. Do not store
      // it; fall through to judging the stored one.
    }

    if (stored) {
      if (await isAlive(stored)) return stored;
      await db
        .update(userTable)
        .set({ image: null, updatedAt: new Date() })
        .where(eq(userTable.id, args.userId));
      return "";
    }
  } catch {
    return fresh ?? stored ?? "";
  }
  return "";
}
