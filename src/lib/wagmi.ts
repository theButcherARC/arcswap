import { createConfig } from "@privy-io/wagmi";
import { http } from "wagmi";
import { arcForPrivy, arcTestnetForPrivy } from "./privy";

/**
 * Wagmi configuration, built on the Privy bridge (@privy-io/wagmi).
 *
 * Chains: Arc Mainnet (5042, default), Arc Testnet (5042002), using the
 * chain objects from src/constants/chains.ts with the Privy RPC
 * override applied (see src/lib/privy.ts).
 *
 * There are no wagmi-native connectors in this config, by design: the
 * bridge strips them and instead syncs Privy wallets into wagmi state.
 * External wallets (MetaMask first, any other injected wallet as
 * fallback) connect through Privy's connect flow and appear here as
 * the active connection; the Privy embedded wallet appears the same
 * way. Every wagmi hook and action in the app reads this one config,
 * so payment flows behave identically whichever wallet is active.
 */
export const wagmiConfig = createConfig({
  chains: [arcForPrivy, arcTestnetForPrivy],
  transports: {
    [arcForPrivy.id]: http("https://rpc.mainnet.arc.io"),
    [arcTestnetForPrivy.id]: http("https://rpc.testnet.arc.io"),
  },
});
