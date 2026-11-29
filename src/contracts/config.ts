import { arc, arcTestnet } from "@/constants/chains";
import type { Address } from "viem";

/**
 * Contract address registry, keyed by chain ID.
 *
 * Arc Mainnet (5042):
 *   USDC     - 0x3600000000000000000000000000000000000000 (native precompile, hardcoded)
 *   EURC     - from NEXT_PUBLIC_EURC_ADDRESS, defaults to Circle's mainnet address
 *   VIBE     - from NEXT_PUBLIC_VIBE_TOKEN_ADDRESS (deploy first via /contracts)
 *   Disperse - from NEXT_PUBLIC_DISPERSE_ADDRESS (deploy first via /contracts)
 *   VibeID   - 0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8 (VibeID Registry, hardcoded)
 *
 * Arc Testnet (5042002): same env vars, used as a fallback / dev network.
 *   VibeID   - 0x6ac5cb9a51e2d994ef564b7033525d75bbc1b488 (VibeID Registry, hardcoded)
 */

interface ContractAddresses {
  usdc: Address;
  eurc: Address;
  vibeToken: Address;
  disperse: Address;
  vibeIdRegistry: Address;
}

const arcAddresses: ContractAddresses = {
  usdc:       "0x3600000000000000000000000000000000000000", // Arc native USDC precompile
  eurc:       (process.env.NEXT_PUBLIC_EURC_ADDRESS        ?? "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1") as Address,
  vibeToken:  (process.env.NEXT_PUBLIC_VIBE_TOKEN_ADDRESS  ?? "") as Address,
  disperse:   (process.env.NEXT_PUBLIC_DISPERSE_ADDRESS    ?? "") as Address,
  vibeIdRegistry: "0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8", // VibeID Registry, Arc Mainnet
};

const arcTestnetAddresses: ContractAddresses = {
  usdc:       "0x3600000000000000000000000000000000000000", // Arc native USDC precompile
  eurc:       (process.env.NEXT_PUBLIC_EURC_ADDRESS        ?? "") as Address,
  vibeToken:  (process.env.NEXT_PUBLIC_VIBE_TOKEN_ADDRESS  ?? "") as Address,
  disperse:   (process.env.NEXT_PUBLIC_DISPERSE_ADDRESS    ?? "") as Address,
  vibeIdRegistry: "0x6ac5cb9a51e2d994ef564b7033525d75bbc1b488", // VibeID Registry, Arc Testnet
};

export const CONTRACT_ADDRESSES: Record<number, ContractAddresses> = {
  [arc.id]: arcAddresses,
  [arcTestnet.id]: arcTestnetAddresses,
};

/**
 * Retrieve contract addresses for the given chain.
 * Throws if the chain is not supported - guard with useArcNetwork first.
 */
export function getContractAddresses(chainId: number): ContractAddresses {
  const addresses = CONTRACT_ADDRESSES[chainId];
  if (!addresses) {
    throw new Error(`No contract addresses configured for chain ${chainId}`);
  }
  return addresses;
}
