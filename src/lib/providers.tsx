"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PrivyProvider } from "@privy-io/react-auth";
import { WagmiProvider } from "@privy-io/wagmi";
import { wagmiConfig } from "./wagmi";
import { PRIVY_APP_ID, arcForPrivy, arcTestnetForPrivy } from "./privy";

/**
 * Providers tree for the entire application.
 *
 * Keeps app/layout.tsx clean - only one import needed there.
 * Order matters: PrivyProvider wraps QueryClientProvider, which wraps
 * the Privy wagmi bridge. The bridge's own connector component reads
 * the QueryClient during render, so the QueryClientProvider must sit
 * above it (the order Privy's wagmi integration documents). The bridge
 * syncs Privy wallets (embedded and external) into the wagmi config
 * from src/lib/wagmi.ts, so the whole app reads one wallet stack.
 *
 * The QueryClient is instantiated once per module load (singleton pattern
 * safe for client components). Do NOT move this inside the component body
 * or it will be recreated on every render.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Disable automatic background refetching for on-chain data -
      // wagmi manages its own staleness for contract reads.
      staleTime: 1000 * 30, // 30 seconds
    },
  },
});

interface ProvidersProps {
  children: React.ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        // X is the proven login from the item 4 test build; email and
        // external wallets are the Privy app defaults that were already
        // on. Google stays OFF until Phase C (it is enabled in the
        // Privy console, not from code).
        loginMethods: ["twitter", "email", "wallet"],
        defaultChain: arcForPrivy,
        supportedChains: [arcForPrivy, arcTestnetForPrivy],
        embeddedWallets: {
          ethereum: { createOnLogin: "users-without-wallets" },
        },
        appearance: { theme: "light", accentColor: "#2775ca" },
      }}
    >
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig}>{children}</WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
