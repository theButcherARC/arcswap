import {
  BaseError,
  ContractFunctionRevertedError,
  formatUnits,
  zeroAddress,
  type Address,
  type PublicClient,
} from "viem";
import { getContractAddresses } from "@/contracts/config";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import { arc, arcTestnet } from "@/constants/chains";

/**
 * VibeID registry service (Phase D).
 *
 * The registry contract is the truth for handles; the app database
 * only caches a claim for display and password sign-in. Handle
 * rules mirror the verified contract source exactly: 3 to 30
 * characters, lowercase a-z, 0-9 and underscore. The contract
 * lowercases before storing, so the exact handle a user confirms
 * here is the normalized one, never a silent different name.
 */

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 30;
const HANDLE_PATTERN = /^[a-z0-9_]+$/;

export function isTestnetChain(chainId: number): boolean {
  return chainId === arcTestnet.id;
}

/** The Arc chain a session targets: testnet only when switched there. */
export function targetChainId(chainId: number): number {
  return isTestnetChain(chainId) ? arcTestnet.id : arc.id;
}

export function networkLabel(chainId: number): string {
  return isTestnetChain(chainId) ? "Arc Testnet" : "Arc";
}

export function registryAddress(chainId: number): Address {
  return getContractAddresses(targetChainId(chainId)).vibeIdRegistry;
}

/**
 * Normalize a suggested handle from an X username: lowercase, drop
 * a leading @, strip characters the registry rejects, clamp to 30.
 * Used only for the prefilled suggestion; the user sees and
 * confirms the exact result before signing.
 */
export function suggestHandleFromX(username: string): string {
  return username
    .trim()
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, HANDLE_MAX);
}

/** Normalize typed input for display: trim, drop @, lowercase. */
export function normalizeTypedHandle(input: string): string {
  return input.trim().replace(/^@/, "").toLowerCase();
}

/** Plain validation reason, or null when the handle shape is valid. */
export function handleShapeError(handle: string): string | null {
  if (!handle) return "Type a handle first.";
  if (handle.length < HANDLE_MIN) {
    return `Handles need at least ${HANDLE_MIN} characters.`;
  }
  if (handle.length > HANDLE_MAX) {
    return `Handles can be at most ${HANDLE_MAX} characters.`;
  }
  if (!HANDLE_PATTERN.test(handle)) {
    return "Handles use lowercase letters, numbers and underscores only.";
  }
  return null;
}

/** Closest variants offered when a handle is taken. */
export function handleVariants(handle: string): string[] {
  const base = handle.slice(0, HANDLE_MAX - 2);
  const candidates = [
    `${base}_1`,
    `${base}1`,
    `the_${handle}`.slice(0, HANDLE_MAX),
    `${base}_hq`,
  ];
  return [...new Set(candidates)].filter(
    (c) => c !== handle && handleShapeError(c) === null,
  );
}

/** Owner of a handle, or the zero address when unclaimed. */
export async function resolveHandle(
  client: PublicClient,
  chainId: number,
  handle: string,
): Promise<Address> {
  return client.readContract({
    address: registryAddress(chainId),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "resolve",
    args: [handle],
  });
}

export async function isHandleAvailable(
  client: PublicClient,
  chainId: number,
  handle: string,
): Promise<boolean> {
  const owner = await resolveHandle(client, chainId, handle);
  return owner === zeroAddress;
}

/** Handle owned by an address, or empty string when none. */
export async function handleOfAddress(
  client: PublicClient,
  chainId: number,
  owner: Address,
): Promise<string> {
  return client.readContract({
    address: registryAddress(chainId),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: [owner],
  });
}

/**
 * Expected network fee for a registry write, in USDC text. Gas is
 * native USDC at 18 decimals on Arc; the estimate is live, never
 * hardcoded. Returns null when the network cannot estimate.
 */
export async function estimateRegistryFeeUsdc(
  client: PublicClient,
  chainId: number,
  account: Address,
  functionName: "register" | "updateAddress",
  args: readonly [string] | readonly [string, Address],
): Promise<{ feeText: string; feeRaw18: bigint } | null> {
  try {
    const [gas, gasPrice] = await Promise.all([
      client.estimateContractGas({
        account,
        address: registryAddress(chainId),
        abi: VIBE_ID_REGISTRY_ABI,
        functionName,
        args: args as never,
      }),
      client.getGasPrice(),
    ]);
    const feeRaw18 = gas * gasPrice;
    const fee = Number(formatUnits(feeRaw18, 18));
    const feeText =
      fee > 0 && fee < 0.000001
        ? "under 0.000001"
        : fee.toLocaleString("en-US", { maximumFractionDigits: 6 });
    return { feeText, feeRaw18 };
  } catch {
    return null;
  }
}

/**
 * Map a registry revert or wallet error to one plain sentence.
 * Raw errors never reach the user.
 */
export function registryErrorText(err: unknown, handle?: string): string {
  if (err instanceof BaseError) {
    const reverted = err.walk(
      (e) => e instanceof ContractFunctionRevertedError,
    ) as ContractFunctionRevertedError | null;
    const name = reverted?.data?.errorName;
    if (name === "HandleTaken") {
      return handle
        ? `@${handle} was just taken by someone else. Pick another handle below.`
        : "That handle was just taken by someone else. Pick another handle below.";
    }
    if (name === "HandleAlreadyOwned") {
      return "This wallet already owns a VibeID handle, so it cannot claim another one.";
    }
    if (name === "HandleNotOwned") {
      return "This wallet does not own that handle, so it cannot move it.";
    }
    if (name === "InvalidHandle") {
      return "That handle does not fit the rules. Use 3 to 30 lowercase letters, numbers and underscores.";
    }
    if (name === "ZeroAddress") {
      return "That wallet address is not valid. Check it and try again.";
    }
    const message = err.shortMessage ?? "";
    if (/user rejected|rejected the request|denied/i.test(message)) {
      return "You cancelled the signature. Nothing was claimed.";
    }
    if (/insufficient funds/i.test(message)) {
      return "Your VibeFlow wallet needs a tiny amount of USDC for the network fee first. Add funds, then claim.";
    }
  }
  return "The claim did not go through. Check your connection and try again.";
}
