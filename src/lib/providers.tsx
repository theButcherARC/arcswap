"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PrivyProvider } from "@privy-io/react-auth";
import { WagmiProvider } from "@privy-io/wagmi";
import { wagmiConfig } from "./wagmi";
import { PRIVY_APP_ID, arcForPrivy, arcTestnetForPrivy } from "./privy";
import { AccountLinker } from "@/components/auth/AccountLinker";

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
        // Phase C1 access model: X and Google are the only login
        // doors. Email and wallet login are retired as entry points;
        // MetaMask is a funding source connected only inside
        // Add funds, never an entry point. Google must also be enabled in the Privy
        // dashboard (console step); until then the Google door shows
        // Privy's own unavailable state and X keeps working.
        // Passkey joined in Phase C4 as a backup login door; it
        // must also be enabled in the Privy dashboard login
        // methods, or enrolment and passkey sign-in will fail.
        loginMethods: ["twitter", "google", "passkey"],
        defaultChain: arcForPrivy,
        supportedChains: [arcForPrivy, arcTestnetForPrivy],
        embeddedWallets: {
          ethereum: { createOnLogin: "users-without-wallets" },
        },
        appearance: { theme: "light", accentColor: "#2775ca" },
      }}
    >
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig}>
          <AccountLinker />
          {children}
        </WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
