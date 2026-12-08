"use client";

import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  PrivyProvider,
  addRpcUrlOverrideToChain,
  usePrivy,
  useWallets,
} from "@privy-io/react-auth";
import { WagmiProvider, createConfig, useSetActiveWallet } from "@privy-io/wagmi";
import {
  useAccount,
  useBalance,
  useConnectors,
  useReadContract,
  useSendTransaction,
  useWaitForTransactionReceipt,
} from "wagmi";
import { http, erc20Abi, formatUnits, parseEther } from "viem";
import { arc, arcTestnet } from "@/constants/chains";
import { getContractAddresses } from "@/contracts/config";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";

/**
 * Item 4 (VibeWallet) Privy test surface. TEST ONLY, not a product screen.
 *
 * Scoping: PrivyProvider and the Privy wagmi bridge live only inside this
 * route's subtree. The root providers (src/lib/providers.tsx) and the
 * existing MetaMask wagmi config are untouched, so every other page in the
 * app behaves exactly as before. Wagmi hooks inside this file bind to the
 * Privy config below, not the root config, because this WagmiProvider is
 * the nearest one in the tree.
 *
 * App ID: NEXT_PUBLIC_PRIVY_APP_ID wins when set. The fallback is the
 * VibeFlow Privy app ID, a public client identifier (safe in browser code),
 * so branch previews work without dashboard env changes.
 */

const PRIVY_APP_ID =
  process.env.NEXT_PUBLIC_PRIVY_APP_ID || "cmx239q3k00a80hl8fzrsjzzc";

// Arc chains with our own RPC URLs forced as the Privy RPC override.
// Privy's default RPC providers are rate limited and do not know Arc, so
// the embedded wallet must talk to rpc.testnet.arc.io / rpc.mainnet.arc.io.
// The repo chain definitions already point at these URLs; the override
// makes Privy use them for embedded-wallet traffic as well.
const arcTestnetForPrivy = addRpcUrlOverrideToChain(
  arcTestnet,
  "https://rpc.testnet.arc.io"
);
const arcForPrivy = addRpcUrlOverrideToChain(arc, "https://rpc.mainnet.arc.io");

const privyWagmiConfig = createConfig({
  chains: [arcTestnetForPrivy, arcForPrivy],
  transports: {
    [arcTestnetForPrivy.id]: http("https://rpc.testnet.arc.io"),
    [arcForPrivy.id]: http("https://rpc.mainnet.arc.io"),
  },
});

const queryClient = new QueryClient();

const TEST_RECIPIENT =
  "0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE" as `0x${string}`;
const USDC_ADDRESS = getContractAddresses(arcTestnet.id).usdc;
const TEST_AMOUNT = "0.01";
const TEST_EXPLORER = arcTestnet.blockExplorers.default.url;

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <span className="mono-label pt-1">{label}</span>
      <div className="min-w-0 text-right">{children}</div>
    </div>
  );
}

function TestBody() {
  const { ready, authenticated, user, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address as `0x${string}` | undefined;

  const wagmiAccount = useAccount();
  const { setActiveWallet } = useSetActiveWallet();
  const connectors = useConnectors();
  const activationInFlight = useRef(false);

  // Bridge activation: Privy knows the embedded wallet, but the wagmi
  // bridge does not mark it connected on its own when the session is
  // restored (its auto-reconnect only fires after a fresh login or
  // connect flow stored a recent connector). Without an active wagmi
  // connection every wagmi action dies with "Connector not connected",
  // which is exactly what the first live send test hit. So as soon as
  // the embedded wallet exists and wagmi is not connected, activate it
  // through the bridge, the same call the Phase B ConnectButton makes.
  // The connectors dependency matters: setActiveWallet silently no-ops
  // until the bridge has synced the embedded wallet's connector into
  // the wagmi config, so a connectors change must re-run this effect.
  useEffect(() => {
    if (!ready || !authenticated || !embedded) return;
    if (wagmiAccount.isConnected || wagmiAccount.isConnecting) return;
    if (activationInFlight.current) return;
    activationInFlight.current = true;
    void setActiveWallet(embedded)
      .catch(() => {
        // A failed activation leaves wagmi disconnected and the row
        // below keeps saying so; the next connectors or wallets change
        // re-runs this effect and tries again.
      })
      .finally(() => {
        activationInFlight.current = false;
      });
  }, [
    ready,
    authenticated,
    embedded,
    connectors,
    wagmiAccount.isConnected,
    wagmiAccount.isConnecting,
    setActiveWallet,
  ]);

  const nativeBalance = useBalance({
    address: embeddedAddress,
    chainId: arcTestnet.id,
    query: { enabled: !!embeddedAddress },
  });

  const tokenBalance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: arcTestnet.id,
    query: { enabled: !!embeddedAddress },
  });

  const {
    sendTransaction,
    data: txHash,
    isPending: sendPending,
    error: sendError,
    reset: resetSend,
  } = useSendTransaction();

  const receipt = useWaitForTransactionReceipt({ hash: txHash });

  const [copied, setCopied] = useState(false);

  const nativeRaw = nativeBalance.data?.value;
  const nativeIsZero = nativeRaw !== undefined && nativeRaw === 0n;
  // Native raw is on the 18-decimal scale. Dividing by 10^12 lands it on
  // the 6-decimal scale the USDC token interface uses.
  const nativeOnTokenScale =
    nativeRaw !== undefined ? nativeRaw / 1_000_000_000_000n : undefined;

  async function copyAddress() {
    if (!embeddedAddress) return;
    try {
      await navigator.clipboard.writeText(embeddedAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function sendTestPayment() {
    resetSend();
    sendTransaction({
      to: TEST_RECIPIENT,
      value: parseEther(TEST_AMOUNT),
      chainId: arcTestnet.id,
    });
  }

  if (!ready) {
    return (
      <Card>
        <p className="text-sm text-[var(--fg-muted)]">Loading Privy...</p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Login</CardTitle>
          {authenticated ? (
            <Button variant="ghost" size="sm" onClick={logout}>
              Log out
            </Button>
          ) : null}
        </CardHeader>
        {!authenticated ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-[var(--fg-muted)]">
              This test build only offers X login, matching the locked
              VibeWallet signup rule: X first, embedded wallet at signup.
            </p>
            <Button onClick={login}>Login with X</Button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            <Row label="X username">
              <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                {user?.twitter?.username
                  ? `@${user.twitter.username}`
                  : "Not provided by X"}
              </span>
              <p className="mt-1 text-xs text-[var(--fg-faint)]">
                Read from the Privy user object. This is the future default
                VibeID.
              </p>
            </Row>
            <Row label="Embedded wallet">
              {embeddedAddress ? (
                <span className="flex items-center justify-end gap-2">
                  <span className="break-all font-mono text-xs text-[var(--fg)]">
                    {embeddedAddress}
                  </span>
                  <Button variant="secondary" size="sm" onClick={copyAddress}>
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </span>
              ) : (
                <span className="text-sm text-[var(--fg-muted)]">
                  No embedded wallet yet. It is created on login for users
                  without a wallet; give it a moment after signing in.
                </span>
              )}
            </Row>
            <Row label="Wagmi bridge sees">
              <span className="font-mono text-xs text-[var(--fg)]">
                {wagmiAccount.address
                  ? `${wagmiAccount.address} on chain ${wagmiAccount.chainId}`
                  : "Not connected yet"}
              </span>
            </Row>
          </div>
        )}
      </Card>

      {authenticated && embeddedAddress ? (
        <Card>
          <CardHeader>
            <CardTitle>Balances on Arc Testnet</CardTitle>
            <span className="mono-label">Chain 5042002</span>
          </CardHeader>
          <div className="divide-y divide-[var(--line)]">
            <Row label="Native balance, 18 decimals">
              <span className="font-mono text-sm text-[var(--fg)]">
                {nativeRaw !== undefined
                  ? `${formatUnits(nativeRaw, 18)} USDC`
                  : "Loading..."}
              </span>
              <p className="mt-1 text-xs text-[var(--fg-faint)]">
                Gas interface. wagmi useBalance reads the native balance.
              </p>
            </Row>
            <Row label="USDC token balance, 6 decimals">
              <span className="font-mono text-sm text-[var(--fg)]">
                {tokenBalance.data !== undefined
                  ? `${formatUnits(tokenBalance.data, 6)} USDC`
                  : "Loading..."}
              </span>
              <p className="mt-1 text-xs text-[var(--fg-faint)]">
                ERC-20 interface, balanceOf on the USDC precompile. Same
                underlying balance as the row above. Amounts below 0.000001
                USDC truncate to zero in this view.
              </p>
            </Row>
            <Row label="Native divided by 10^12">
              <span className="font-mono text-sm text-[var(--fg)]">
                {nativeOnTokenScale !== undefined
                  ? `${formatUnits(nativeOnTokenScale, 6)} USDC`
                  : "Loading..."}
              </span>
              <p className="mt-1 text-xs text-[var(--fg-faint)]">
                The conversion that lands the 18-decimal native figure on
                the 6-decimal token scale. It should match the token row.
              </p>
            </Row>
          </div>

          <div className="mt-6 border-t border-[var(--line)] pt-5">
            <p className="mono-label mb-3">Test send</p>
            {nativeIsZero ? (
              <p className="text-sm text-[var(--fg-muted)]">
                This wallet needs test USDC first. Copy the address above
                and fund it from the Circle faucet (faucet.circle.com, Arc
                Testnet), then come back and send.
              </p>
            ) : (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-[var(--fg-muted)]">
                  Send {TEST_AMOUNT} USDC (native transfer) from the
                  embedded wallet to {TEST_RECIPIENT} on Arc Testnet.
                </p>
                <Button
                  onClick={sendTestPayment}
                  disabled={sendPending || receipt.isLoading}
                  isLoading={sendPending || receipt.isLoading}
                >
                  Send {TEST_AMOUNT} USDC test payment
                </Button>
              </div>
            )}
            {sendError ? (
              <p className="mt-3 text-sm text-[var(--danger)]">
                Send failed: {sendError.message.split("\n")[0]}
              </p>
            ) : null}
            {txHash ? (
              <p className="mt-3 break-all font-mono text-xs text-[var(--fg)]">
                Tx:{" "}
                <a
                  className="text-[var(--accent)] underline"
                  href={`${TEST_EXPLORER}/tx/${txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {txHash}
                </a>{" "}
                {receipt.isSuccess
                  ? "(confirmed onchain)"
                  : receipt.isError
                    ? "(failed onchain)"
                    : "(waiting for confirmation)"}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>What this test proves</CardTitle>
        </CardHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--fg-muted)]">
          <li>
            X login works and the X username is readable from the Privy user
            object, which is what the default VibeID needs.
          </li>
          <li>
            An embedded wallet is created on login for a user who has no
            wallet yet.
          </li>
          <li>
            The embedded wallet runs on Arc Testnet (chain 5042002) through
            our own RPC URL, not a Privy default RPC.
          </li>
          <li>
            A native USDC send from the embedded wallet confirms onchain.
          </li>
          <li>
            The 18-decimal native balance and the 6-decimal USDC token
            balance are the same money on two interfaces, shown side by side
            without mixing the scales.
          </li>
        </ul>
        <p className="mt-4 text-xs text-[var(--fg-faint)]">
          Test surface for roadmap item 4 (VibeWallet). Testnet only. Not a
          product screen and not linked from the app navigation.
        </p>
      </Card>
    </div>
  );
}

export default function WalletTest() {
  if (!PRIVY_APP_ID) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Privy is not configured</CardTitle>
        </CardHeader>
        <p className="text-sm text-[var(--fg-muted)]">
          NEXT_PUBLIC_PRIVY_APP_ID is empty, so the wallet test cannot run.
          The rest of the app is unaffected. Set the variable and reload to
          run the test.
        </p>
      </Card>
    );
  }

  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["twitter"],
        defaultChain: arcTestnetForPrivy,
        supportedChains: [arcTestnetForPrivy, arcForPrivy],
        embeddedWallets: {
          ethereum: { createOnLogin: "users-without-wallets" },
        },
        appearance: { theme: "light", accentColor: "#2775ca" },
      }}
    >
      {/* Provider order mirrors the Phase B root providers: Privy wraps
          QueryClientProvider, which wraps the bridge WagmiProvider. */}
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={privyWagmiConfig}>
          <TestBody />
        </WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
