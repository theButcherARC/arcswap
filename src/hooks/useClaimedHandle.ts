"use client";

import { useWallets } from "@privy-io/react-auth";
import { useReadContract } from "wagmi";
import type { Address } from "viem";
import { arc } from "@/constants/chains";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import { registryAddress } from "@/services/vibeIdService";

/**
 * The claimed VibeID handle for the signed-in embedded wallet,
 * read from the VibeID registry on Arc mainnet (the same
 * handleOf read the claim card and Add funds use). The registry
 * is the truth; there is no other VibeID. Returns null while
 * loading, signed out, or when nothing is claimed yet, and
 * `loaded` tells loading apart from unclaimed.
 */
export function useClaimedHandle(): { handle: string | null; loaded: boolean } {
  const { wallets } = useWallets();
  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address as Address | undefined;
  const { data, isFetched } = useReadContract({
    address: registryAddress(arc.id),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: arc.id,
    query: { enabled: !!embeddedAddress },
  });
  return {
    handle: data ? String(data) : null,
    loaded: !!embeddedAddress && isFetched,
  };
}
