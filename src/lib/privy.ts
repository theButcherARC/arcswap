import { addRpcUrlOverrideToChain } from "@privy-io/react-auth";
import { arc, arcTestnet } from "@/constants/chains";

/**
 * Privy (VibeWallet, roadmap item 4) shared configuration.
 *
 * App ID: NEXT_PUBLIC_PRIVY_APP_ID wins when set. The fallback is the
 * VibeFlow Privy app ID, a public client identifier (safe in browser
 * code), so previews and local runs work without dashboard env changes.
 * Production should still set the variable explicitly.
 */
export const PRIVY_APP_ID =
  process.env.NEXT_PUBLIC_PRIVY_APP_ID || "cmx239q3k00a80hl8fzrsjzzc";

// Arc chains with our own RPC URLs forced as the Privy RPC override.
// Privy's default RPC providers are rate limited and do not know Arc,
// so Privy wallet traffic (embedded wallet signing, balance reads) must
// go to rpc.mainnet.arc.io / rpc.testnet.arc.io. The repo chain
// definitions already point at these URLs; the override makes Privy
// use them too. Both chains get the override: forgetting one chain was
// the classic failure mode in the item 4 research.
export const arcForPrivy = addRpcUrlOverrideToChain(
  arc,
  "https://rpc.mainnet.arc.io",
);
export const arcTestnetForPrivy = addRpcUrlOverrideToChain(
  arcTestnet,
  "https://rpc.testnet.arc.io",
);
