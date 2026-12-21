import { randomUUID } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  createPublicClient,
  http,
  zeroAddress,
  type Address,
} from "viem";
import { db } from "@/lib/db";
import { privyLinks, vibeidClaims } from "@/lib/db/schema";
import { arc, arcTestnet } from "@/constants/chains";
import { getContractAddresses } from "@/contracts/config";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import { handleShapeError, normalizeTypedHandle } from "@/services/vibeIdService";

/**
 * VibeID claim cache (Phase D).
 *
 * The registry contract is the truth. This module only caches a
 * claim after reading resolve() onchain and matching the owner to
 * the account's embedded wallet from privy_links, so a client can
 * never cache a handle it does not own. The cache feeds display
 * and password sign-in by handle (mainnet claims only).
 */

let tableReady: Promise<void> | null = null;
export function ensureVibeIdClaimsTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS vibeid_claims (
          id text PRIMARY KEY,
          "userId" text NOT NULL,
          handle text NOT NULL,
          "walletAddress" text NOT NULL,
          "chainId" integer NOT NULL,
          "txHash" text,
          "createdAt" timestamp NOT NULL DEFAULT now(),
          "updatedAt" timestamp NOT NULL DEFAULT now(),
          UNIQUE ("userId", "chainId")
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

function rpcClient(chainId: number) {
  const chain = chainId === arcTestnet.id ? arcTestnet : arc;
  return createPublicClient({ chain, transport: http() });
}

export interface CachedClaim {
  handle: string;
  walletAddress: string;
  chainId: number;
  txHash: string | null;
}

export async function cachedClaimsForUser(
  userId: string,
): Promise<CachedClaim[]> {
  await ensureVibeIdClaimsTable();
  const rows = await db
    .select()
    .from(vibeidClaims)
    .where(eq(vibeidClaims.userId, userId));
  return rows.map((r) => ({
    handle: r.handle,
    walletAddress: r.walletAddress,
    chainId: r.chainId,
    txHash: r.txHash,
  }));
}

/** App user id owning a claimed mainnet handle, for password sign-in. */
export async function userIdForClaimedHandle(
  handle: string,
): Promise<string | null> {
  await ensureVibeIdClaimsTable();
  const [row] = await db
    .select({ userId: vibeidClaims.userId })
    .from(vibeidClaims)
    .where(
      and(
        eq(vibeidClaims.handle, handle),
        eq(vibeidClaims.chainId, arc.id),
      ),
    )
    .limit(1);
  return row?.userId ?? null;
}

/**
 * Wallet owning a claimed mainnet handle, from the verified claim
 * cache, for pay-by-handle resolution. Null when unclaimed.
 */
export async function claimedWalletForHandle(
  handle: string,
): Promise<string | null> {
  await ensureVibeIdClaimsTable();
  const [row] = await db
    .select({ walletAddress: vibeidClaims.walletAddress })
    .from(vibeidClaims)
    .where(
      and(
        eq(vibeidClaims.handle, handle),
        eq(vibeidClaims.chainId, arc.id),
      ),
    )
    .limit(1);
  return row?.walletAddress ?? null;
}

export type CacheClaimResult =
  | { ok: true; claim: CachedClaim }
  | { ok: false; error: string; status: number };

/**
 * Verify a claim onchain, then cache it. The owner read from the
 * registry must equal the embedded wallet linked to this account;
 * anything else is refused and nothing is written.
 */
export async function verifyAndCacheClaim(args: {
  userId: string;
  handle: string;
  chainId: number;
  txHash?: string | null;
}): Promise<CacheClaimResult> {
  const handle = normalizeTypedHandle(args.handle);
  if (handleShapeError(handle)) {
    return { ok: false, error: "That handle does not fit the rules.", status: 400 };
  }
  const chainId = args.chainId === arcTestnet.id ? arcTestnet.id : arc.id;

  const [link] = await db
    .select({
      embeddedWalletAddress: privyLinks.embeddedWalletAddress,
      xSubject: privyLinks.xSubject,
      xUsername: privyLinks.xUsername,
    })
    .from(privyLinks)
    .where(eq(privyLinks.userId, args.userId))
    .limit(1);
  // Hard rule (Haroon): without X there is no username and no
  // VibeID. Google-only and password-only accounts are refused
  // here even if a client somehow reaches the claim write.
  if (!link?.xSubject && !link?.xUsername) {
    return {
      ok: false,
      error: "Without X there is no VibeID. Connect X first.",
      status: 403,
    };
  }
  const embedded = link.embeddedWalletAddress;
  if (!embedded) {
    return {
      ok: false,
      error: "Sign in with X first, then claim.",
      status: 400,
    };
  }

  let owner: Address;
  try {
    owner = await rpcClient(chainId).readContract({
      address: getContractAddresses(chainId).vibeIdRegistry,
      abi: VIBE_ID_REGISTRY_ABI,
      functionName: "resolve",
      args: [handle],
    });
  } catch {
    return {
      ok: false,
      error: "Could not read the registry right now. Try again.",
      status: 502,
    };
  }
  if (owner === zeroAddress || owner.toLowerCase() !== embedded.toLowerCase()) {
    return {
      ok: false,
      error: "That handle is not owned by your VibeFlow wallet on this network.",
      status: 400,
    };
  }

  await ensureVibeIdClaimsTable();
  const txHash =
    args.txHash && /^0x[0-9a-fA-F]{64}$/.test(args.txHash)
      ? args.txHash
      : null;
  const [existing] = await db
    .select()
    .from(vibeidClaims)
    .where(
      and(eq(vibeidClaims.userId, args.userId), eq(vibeidClaims.chainId, chainId)),
    )
    .limit(1);
  if (existing) {
    await db
      .update(vibeidClaims)
      .set({
        handle,
        walletAddress: owner,
        txHash: txHash ?? existing.txHash,
        updatedAt: new Date(),
      })
      .where(eq(vibeidClaims.id, existing.id));
  } else {
    await db.insert(vibeidClaims).values({
      id: randomUUID(),
      userId: args.userId,
      handle,
      walletAddress: owner,
      chainId,
      txHash,
    });
  }
  return {
    ok: true,
    claim: { handle, walletAddress: owner, chainId, txHash },
  };
}
