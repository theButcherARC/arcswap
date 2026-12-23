import { createPublicKey, verify as cryptoVerify } from "crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { privyLinks } from "@/lib/db/schema";
import { PRIVY_APP_ID } from "@/lib/privy";
import type { LinkedAccountLike } from "@/lib/access";

/**
 * Server-side app session (VibeWallet Phase C1).
 *
 * Two sessions exist during the access-model transition, and every
 * check names which one it trusts:
 *
 * 1. Privy session: a Privy identity token (preferred, carries the
 *    linked accounts) or access token in the Authorization header,
 *    verified against Privy's JWKS for this app. This is the login
 *    surface going forward (X and Google).
 * 2. Better Auth session: the existing app account cookie. It stays
 *    trusted for account data during the transition and becomes the
 *    password and 2FA layer in C2 and C3. It never authorizes a
 *    wallet action; signing always needs the wallet layer.
 *
 * requireAppSession accepts either and resolves the app user id:
 * directly from the Better Auth session, or through the privy_links
 * mapping for a Privy session. Account linking never matches by
 * email; the mapping row is created by /api/account/link from a
 * verified Privy token only.
 */

export interface AppSession {
  /** Which session proved this request. */
  source: "privy" | "better-auth";
  /** App user id (Better Auth user table), when resolved. */
  appUserId: string | null;
  /** Privy user DID, when the Privy session proved the request. */
  privyUserId: string | null;
  /**
   * Linked accounts from a verified Privy identity token. Null when
   * the request carried an access token (no user data) or a Better
   * Auth cookie; callers must not treat absence as "not linked".
   */
  linkedAccounts: LinkedAccountLike[] | null;
}

interface PrivyClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  exp: number;
  linked_accounts?: string;
}

const JWKS_URL =
  "https://auth.privy.io/api/v1/apps/" + PRIVY_APP_ID + "/jwks.json";

interface Jwk {
  kid?: string;
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  alg?: string;
  use?: string;
}

let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;
let lastForcedFetchAt = 0;
const JWKS_TTL_MS = 10 * 60 * 1000;

async function fetchJwks(force: boolean): Promise<Jwk[]> {
  if (!force && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  // Unknown-kid tokens must not force an outbound fetch per request:
  // at most one forced refetch per minute, 5s timeout either way.
  if (force && jwksCache && Date.now() - lastForcedFetchAt < 60_000) {
    return jwksCache.keys;
  }
  if (force) lastForcedFetchAt = Date.now();
  const res = await fetch(JWKS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error("Privy JWKS unavailable");
  const json = (await res.json()) as { keys?: Jwk[] };
  const keys = json.keys ?? [];
  jwksCache = { keys, fetchedAt: Date.now() };
  return keys;
}

function base64UrlDecode(segment: string): Buffer {
  return Buffer.from(segment.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/**
 * Verify a Privy JWT (identity or access token) without an extra
 * dependency: ES256 signature against the app JWKS, issuer pinned to
 * privy.io, audience pinned to this app id, expiry checked. A valid
 * signature alone is not proof the token was issued to this app, so
 * the audience check is mandatory and never skipped.
 */
export async function verifyPrivyToken(
  token: string,
): Promise<PrivyClaims | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerSeg, payloadSeg, signatureSeg] = parts;
    const header = JSON.parse(base64UrlDecode(headerSeg).toString("utf8")) as {
      alg?: string;
      kid?: string;
      typ?: string;
    };
    if (header.alg !== "ES256") return null;

    let keys = await fetchJwks(false);
    let jwk = keys.find((k) => k.kid === header.kid) ?? keys[0];
    if (!jwk || (header.kid && jwk.kid !== header.kid)) {
      // Unknown key id: signing keys rotate, refetch once.
      keys = await fetchJwks(true);
      jwk = keys.find((k) => k.kid === header.kid) ?? keys[0];
    }
    if (!jwk) return null;

    const publicKey = createPublicKey({
      key: jwk as never,
      format: "jwk",
    });
    const signed = Buffer.from(headerSeg + "." + payloadSeg, "utf8");
    const signature = base64UrlDecode(signatureSeg);
    // JWS ES256 signatures are raw r||s; node wants ieee-p1363 here.
    const valid = cryptoVerify(
      "sha256",
      signed,
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      signature,
    );
    if (!valid) return null;

    const claims = JSON.parse(
      base64UrlDecode(payloadSeg).toString("utf8"),
    ) as PrivyClaims;
    if (claims.iss !== "privy.io") return null;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(PRIVY_APP_ID)) return null;
    if (!claims.sub) return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

function parseLinkedAccounts(
  claims: PrivyClaims,
): LinkedAccountLike[] | null {
  if (!claims.linked_accounts) return null;
  try {
    const parsed = JSON.parse(claims.linked_accounts) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed as LinkedAccountLike[];
  } catch {
    return null;
  }
}

/**
 * Resolve the app session for an API request, or null when the
 * caller is signed out. Trust order: Privy bearer token first (the
 * login surface), then the Better Auth cookie (account layer).
 */

export async function requireAppSession(
  req: Request,
): Promise<AppSession | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (authorization.toLowerCase().startsWith("bearer ")) {
    const claims = await verifyPrivyToken(authorization.slice(7).trim());
    if (claims) {
      let appUserId: string | null = null;
      try {
        const [link] = await db
          .select({ userId: privyLinks.userId })
          .from(privyLinks)
          .where(eq(privyLinks.privyUserId, claims.sub))
          .limit(1);
        appUserId = link?.userId ?? null;
      } catch {
        // Mapping lookup unavailable (for example the table does not
        // exist yet). The Privy session is still proven; routes that
        // need the app user id answer 401 until linking lands.
        appUserId = null;
      }
      return {
        source: "privy",
        appUserId,
        privyUserId: claims.sub,
        linkedAccounts: parseLinkedAccounts(claims),
      };
    }
    // A bearer token was presented and failed verification. Do not
    // fall through to the cookie: a bad token is a signed-out call.
    return null;
  }

  // CSRF guard (audit 2026-12-23): cookie-authenticated mutations
  // must be same-origin. Bearer requests above are not cookie
  // ambient authority and skip this. A cross-site form or fetch can
  // send the cookie but cannot forge a matching Origin header.
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase())) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite === "cross-site") return null;
    if (origin) {
      try {
        if (new URL(origin).host !== host) return null;
      } catch {
        return null;
      }
    }
  }

  const session = await auth.api
    .getSession({ headers: await headers() })
    .catch(() => null);
  if (session?.user?.id) {
    return {
      source: "better-auth",
      appUserId: session.user.id,
      privyUserId: null,
      linkedAccounts: null,
    };
  }
  return null;
}

export function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: "Sign in to continue" },
    { status: 401 },
  );
}
