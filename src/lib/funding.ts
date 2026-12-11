import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseUnits,
  type Address,
  type EIP1193Provider,
} from "viem";
import { arc, arcTestnet } from "@/constants/chains";
import { TOKENS } from "@/constants/tokens";

/**
 * Phase F funding helpers (VibeWallet).
 *
 * Two routes move USDC into the embedded Privy wallet:
 *  A. Same-chain transfer from a connected external wallet (MetaMask)
 *     on Arc itself.
 *  B. Bridge-in from another chain through Circle Bridge Kit (CCTP),
 *     with Circle's Forwarding Service minting to the embedded address,
 *     so the embedded wallet never has to sign or hold gas first.
 *
 * Bridge Kit needs no API key or Circle account for browser-wallet
 * bridging (verified against Circle and Arc docs, Dec 10 2026). The
 * SDK is imported dynamically so its weight only loads on the
 * Add funds page, and it is typed through the small local surface
 * below so SDK minor-version type drift cannot break the build.
 */

export const USDC_ADDRESS = TOKENS.USDC.address as Address;
export const USDC_DECIMALS = 6;

export interface BridgeSourceChain {
  /** Bridge Kit chain identifier. */
  id: string;
  label: string;
  explorerTx: string;
}

export const BRIDGE_SOURCES_MAINNET: BridgeSourceChain[] = [
  { id: "Base", label: "Base", explorerTx: "https://basescan.org/tx/" },
  { id: "Ethereum", label: "Ethereum", explorerTx: "https://etherscan.io/tx/" },
  { id: "Arbitrum", label: "Arbitrum", explorerTx: "https://arbiscan.io/tx/" },
  { id: "Optimism", label: "OP Mainnet", explorerTx: "https://optimistic.etherscan.io/tx/" },
  { id: "Polygon", label: "Polygon PoS", explorerTx: "https://polygonscan.com/tx/" },
  { id: "Avalanche", label: "Avalanche", explorerTx: "https://snowtrace.io/tx/" },
];

export const BRIDGE_SOURCES_TESTNET: BridgeSourceChain[] = [
  { id: "Ethereum_Sepolia", label: "Ethereum Sepolia", explorerTx: "https://sepolia.etherscan.io/tx/" },
  { id: "Base_Sepolia", label: "Base Sepolia", explorerTx: "https://sepolia.basescan.org/tx/" },
  { id: "Arbitrum_Sepolia", label: "Arbitrum Sepolia", explorerTx: "https://sepolia.arbiscan.io/tx/" },
  { id: "Optimism_Sepolia", label: "OP Sepolia", explorerTx: "https://sepolia-optimism.etherscan.io/tx/" },
];

export function arcChainFor(isTestnet: boolean) {
  return isTestnet ? arcTestnet : arc;
}

export function arcExplorerTx(isTestnet: boolean, hash: string): string {
  const base = isTestnet
    ? "https://explorer.testnet.arc.io/tx/"
    : "https://explorer.arc.io/tx/";
  return base + hash;
}

const ERC20_TRANSFER_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

/**
 * Route A: simulate, then send USDC on Arc from the external wallet
 * to the embedded address. Returns the transaction hash once the
 * wallet has signed; confirmation is the caller's job.
 */
export async function transferUsdcOnArc(args: {
  provider: unknown;
  from: Address;
  to: Address;
  amount: string;
  isTestnet: boolean;
}): Promise<`0x${string}`> {
  const chain = arcChainFor(args.isTestnet);
  const value = parseUnits(args.amount, USDC_DECIMALS);

  const publicClient = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });

  // Simulate first so a doomed send fails here with a readable
  // reason instead of inside the wallet prompt (DESIGN.md §8).
  const { request } = await publicClient.simulateContract({
    account: args.from,
    address: USDC_ADDRESS,
    abi: ERC20_TRANSFER_ABI,
    functionName: "transfer",
    args: [args.to, value],
  });

  const walletClient = createWalletClient({
    account: args.from,
    chain,
    transport: custom(args.provider as EIP1193Provider),
  });

  return walletClient.writeContract(request);
}

export async function waitForArcReceipt(
  hash: `0x${string}`,
  isTestnet: boolean,
): Promise<"success" | "reverted"> {
  const chain = arcChainFor(isTestnet);
  const publicClient = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return receipt.status;
}

/* ------------------------------------------------------------------ */
/* Route B: Circle Bridge Kit                                          */
/* ------------------------------------------------------------------ */

export interface BridgeFeeLine {
  type: string;
  amount: string | null;
}

export interface BridgeEstimate {
  fees: BridgeFeeLine[];
  /** Sum of the USDC fees deducted from the minted amount. */
  totalFeeUsdc: number;
}

export type BridgeStepName = "approve" | "burn" | "fetchAttestation" | "mint";

export interface BridgeOutcome {
  state: "success" | "error" | "pending";
  steps: { name: string; state: string; txHash?: string }[];
  /** Raw Bridge Kit result, kept so a failed bridge can be resumed with retryBridgeIn. */
  resumable: unknown;
}

interface BridgeKitResult {
  state: "success" | "error" | "pending";
  steps?: {
    name: string;
    state: string;
    data?: { txHash?: string };
    txHash?: string;
  }[];
}

interface BridgeKitLike {
  estimate: (params: unknown) => Promise<{
    fees?: { type: string; amount: string | null }[];
  }>;
  bridge: (params: unknown) => Promise<BridgeKitResult>;
  retry: (
    result: unknown,
    context: { from: unknown; to?: unknown },
  ) => Promise<BridgeKitResult>;
  on: (
    event: BridgeStepName | "*",
    handler: (event: { method?: string; values?: { txHash?: string } }) => void,
  ) => void;
}

async function loadBridgeKit(provider: unknown) {
  const [{ BridgeKit }, { createViemAdapterFromProvider }] =
    await Promise.all([
      import("@circle-fin/bridge-kit"),
      import("@circle-fin/adapter-viem-v2"),
    ]);
  const kit = new BridgeKit() as unknown as BridgeKitLike;
  const adapter = await createViemAdapterFromProvider({
    provider: provider as never,
    capabilities: { addressContext: "user-controlled" },
  });
  return { kit, adapter };
}

function bridgeParams(args: {
  adapter: unknown;
  sourceChainId: string;
  recipient: Address;
  amount: string;
  isTestnet: boolean;
}) {
  return {
    from: { adapter: args.adapter, chain: args.sourceChainId },
    to: {
      recipientAddress: args.recipient,
      chain: args.isTestnet ? "Arc_Testnet" : "Arc",
      useForwarder: true,
    },
    amount: args.amount,
  };
}

export async function estimateBridgeIn(args: {
  provider: unknown;
  sourceChainId: string;
  recipient: Address;
  amount: string;
  isTestnet: boolean;
}): Promise<BridgeEstimate> {
  const { kit, adapter } = await loadBridgeKit(args.provider);
  const estimate = await kit.estimate(
    bridgeParams({ ...args, adapter }),
  );
  const fees = (estimate.fees ?? []).map((f) => ({
    type: f.type,
    amount: f.amount,
  }));
  const totalFeeUsdc = fees.reduce(
    (sum, f) => sum + (f.amount ? Number(f.amount) : 0),
    0,
  );
  return { fees, totalFeeUsdc };
}

function listenForSteps(
  kit: BridgeKitLike,
  onStep?: (step: BridgeStepName, txHash?: string) => void,
) {
  if (!onStep) return;
  const steps: BridgeStepName[] = [
    "approve",
    "burn",
    "fetchAttestation",
    "mint",
  ];
  for (const step of steps) {
    kit.on(step, (event) => onStep(step, event?.values?.txHash));
  }
}

function toOutcome(result: BridgeKitResult): BridgeOutcome {
  return {
    state: result.state,
    steps: (result.steps ?? []).map((s) => ({
      name: s.name,
      state: s.state,
      txHash: s.data?.txHash ?? s.txHash,
    })),
    resumable: result,
  };
}

export async function executeBridgeIn(args: {
  provider: unknown;
  sourceChainId: string;
  recipient: Address;
  amount: string;
  isTestnet: boolean;
  onStep?: (step: BridgeStepName, txHash?: string) => void;
}): Promise<BridgeOutcome> {
  const { kit, adapter } = await loadBridgeKit(args.provider);
  listenForSteps(kit, args.onStep);
  return toOutcome(await kit.bridge(bridgeParams({ ...args, adapter })));
}

/**
 * Resume a bridge that failed part-way (for example after the burn) with
 * kit.retry(). Completed steps are not repeated. The destination is the
 * Forwarding Service, so no destination adapter is passed.
 */
export async function retryBridgeIn(args: {
  provider: unknown;
  resumable: unknown;
  onStep?: (step: BridgeStepName, txHash?: string) => void;
}): Promise<BridgeOutcome> {
  const { kit, adapter } = await loadBridgeKit(args.provider);
  listenForSteps(kit, args.onStep);
  return toOutcome(
    await kit.retry(args.resumable, { from: adapter, to: undefined }),
  );
}

/** Plain-words error text for wallet and bridge failures. */
export function fundingErrorText(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : String(error ?? "Unknown error");
  const lower = raw.toLowerCase();
  if (
    lower.includes("user rejected") ||
    lower.includes("user denied") ||
    lower.includes("rejected the request")
  ) {
    return "You declined the request in your wallet. Nothing was sent.";
  }
  if (lower.includes("insufficient funds") || lower.includes("exceeds balance")) {
    return "Not enough USDC (or gas) in that wallet for this amount.";
  }
  if (lower.includes("chain") && lower.includes("switch")) {
    return "Your wallet could not switch networks. Switch it manually and try again.";
  }
  // Keep the first line, trimmed, so the reason stays readable.
  const firstLine = raw.split("\n")[0].trim();
  return firstLine.length > 180 ? firstLine.slice(0, 180) + "..." : firstLine;
}
