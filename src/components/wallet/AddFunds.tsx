"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useChainId, useReadContract } from "wagmi";
import {
  useConnectWallet,
  useCreateWallet,
  usePrivy,
  useWallets,
  type ConnectedWallet,
} from "@privy-io/react-auth";
import { formatUnits, parseUnits, type Address } from "viem";
import { arc, arcTestnet } from "@/constants/chains";
import { ROUTES } from "@/constants/routes";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { ConnectXPrompt } from "@/components/auth/ConnectXPrompt";
import { truncateAddress } from "@/utils/address";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import { registryAddress } from "@/services/vibeIdService";
import { hasXLinked } from "@/lib/access";
import {
  BRIDGE_SOURCES_MAINNET,
  BRIDGE_SOURCES_TESTNET,
  USDC_ADDRESS,
  USDC_DECIMALS,
  arcExplorerTx,
  estimateBridgeIn,
  executeBridgeIn,
  retryBridgeIn,
  fundingErrorText,
  transferUsdcOnArc,
  waitForArcReceipt,
  type BridgeEstimate,
  type BridgeOutcome,
  type BridgeStepName,
} from "@/lib/funding";

/**
 * Add funds (VibeWallet Phase F).
 *
 * The embedded Privy wallet is the app wallet. This surface shows its
 * address (copy + QR, works with nothing else connected), its live
 * USDC balance, and the two funding routes: transfer from a connected
 * external wallet on Arc, or bridge in from another chain through
 * Circle Bridge Kit with the Forwarding Service minting to the
 * embedded address. The funded state gates the VibeID claim prompt.
 */

const BALANCE_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

const ICONS: Record<string, ReactNode> = {
  wallet: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  ),
  send: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4Z" />
    </svg>
  ),
  bridge: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21v-7" />
      <path d="M20 21v-7" />
      <path d="M2 14c4-5 8-7 10-7s6 2 10 7" />
      <path d="M2 18h20" />
    </svg>
  ),
  badge: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="9" r="6" />
      <path d="m8.5 14-2 7 5.5-3 5.5 3-2-7" />
    </svg>
  ),
};

function validAmount(amount: string): boolean {
  if (!/^\d+(\.\d{1,6})?$/.test(amount.trim())) return false;
  try {
    return parseUnits(amount.trim(), USDC_DECIMALS) > 0n;
  } catch {
    return false;
  }
}

function fmtUsdc(raw: bigint | undefined): string {
  if (raw === undefined) return "...";
  const n = Number(formatUnits(raw, USDC_DECIMALS));
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

type RoutePhase =
  | "idle"
  | "review"
  | "estimating"
  | "waiting"
  | "confirming"
  | "done"
  | "failed";

function StatusNote({
  tone,
  children,
}: {
  tone: "info" | "success" | "danger";
  children: ReactNode;
}) {
  const styles =
    tone === "success"
      ? "bg-[var(--success-soft)] text-[var(--success)]"
      : tone === "danger"
        ? "bg-[var(--danger-soft)] text-[var(--danger)]"
        : "bg-[var(--accent-soft)] text-[var(--fg)]";
  return (
    <p className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${styles}`}>
      {children}
    </p>
  );
}

function ReviewRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="vf-card-sub divide-y divide-[var(--line)] px-4">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-center justify-between gap-4 py-3"
        >
          <span className="text-sm text-[var(--fg-muted)]">{label}</span>
          <span className="min-w-0 truncate text-right text-sm font-semibold text-[var(--fg)]">
            {value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AddFunds() {
  const { ready, authenticated, login, user } = usePrivy();
  const { wallets } = useWallets();
  const { connectWallet } = useConnectWallet();
  const { createWallet } = useCreateWallet();
  const chainId = useChainId();

  const isTestnet = chainId === arcTestnet.id;
  const network = isTestnet ? arcTestnet : arc;
  const networkLabel = isTestnet ? "Arc Testnet" : "Arc";

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const external = wallets.find((w) => w.walletClientType !== "privy");
  const embeddedAddress = embedded?.address as Address | undefined;
  const externalAddress = external?.address as Address | undefined;

  const { data: embeddedRaw, refetch: refetchEmbedded } = useReadContract({
    address: USDC_ADDRESS,
    abi: BALANCE_ABI,
    functionName: "balanceOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: network.id,
    query: { enabled: !!embeddedAddress, refetchInterval: 15000 },
  });
  const { data: externalRaw, refetch: refetchExternal } = useReadContract({
    address: USDC_ADDRESS,
    abi: BALANCE_ABI,
    functionName: "balanceOf",
    args: externalAddress ? [externalAddress] : undefined,
    chainId: network.id,
    query: { enabled: !!externalAddress, refetchInterval: 15000 },
  });

  const funded = (embeddedRaw ?? 0n) > 0n;

  const { data: ownedHandle } = useReadContract({
    address: registryAddress(network.id),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: network.id,
    query: { enabled: !!embeddedAddress },
  });

  // If Privy is slow to initialise (poor network), do not leave the
  // page on a skeleton forever: fall through to the sign-in card.
  const [readyTimedOut, setReadyTimedOut] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReadyTimedOut(true), 10000);
    return () => clearTimeout(timer);
  }, [ready]);

  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!embeddedAddress) return;
    let cancelled = false;
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const styles = getComputedStyle(document.documentElement);
        const dark = styles.getPropertyValue("--fg").trim() || "#0b0d16";
        const light =
          styles.getPropertyValue("--bg-raised").trim() || "#ffffff";
        const url = await QRCode.toDataURL(embeddedAddress, {
          margin: 1,
          width: 224,
          color: { dark, light },
        });
        if (!cancelled) setQr(url);
      } catch {
        if (!cancelled) setQr(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [embeddedAddress]);

  const copyAddress = async () => {
    if (!embeddedAddress) return;
    try {
      await navigator.clipboard.writeText(embeddedAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  if (!ready && !readyTimedOut) {
    return (
      <div className="vf-card p-6" aria-busy="true">
        <div className="h-5 w-40 animate-pulse rounded bg-[var(--glass-strong)]" />
        <div className="mt-4 h-4 w-64 animate-pulse rounded bg-[var(--glass-strong)]" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="vf-card p-6 sm:p-8">
        <SectionHeader
          icon={ICONS.wallet}
          title="Your VibeFlow wallet"
          subtitle="Sign in with X or email and VibeFlow creates your wallet for you. Then you can add USDC to it here."
        />
        <button
          type="button"
          onClick={login}
          className="vf-btn-primary pressable mt-6"
        >
          Sign in
        </button>
      </div>
    );
  }

  if (!embedded) {
    return (
      <div className="vf-card p-6 sm:p-8">
        <SectionHeader
          icon={ICONS.wallet}
          title="Create your VibeFlow wallet"
          subtitle="You signed in with an external wallet. Create your VibeFlow wallet to hold your balance inside the app. Your external wallet stays your funding source."
        />
        {createError ? (
          <div className="mt-5">
            <StatusNote tone="danger">{createError}</StatusNote>
          </div>
        ) : null}
        <button
          type="button"
          disabled={creating}
          onClick={async () => {
            setCreating(true);
            setCreateError(null);
            try {
              await createWallet();
            } catch (error) {
              setCreateError(fundingErrorText(error));
            } finally {
              setCreating(false);
            }
          }}
          className="vf-btn-primary pressable mt-6"
        >
          {creating ? "Creating wallet..." : "Create my VibeFlow wallet"}
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        {/* Wallet card: balance, address, QR */}
        <section className="vf-card p-6">
          <SectionHeader
            icon={ICONS.wallet}
            title="Your VibeFlow wallet"
            subtitle={`USDC on ${networkLabel}. Send to this address from any wallet or exchange.`}
            right={
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide ${
                  funded
                    ? "bg-[var(--success-soft)] text-[var(--success)]"
                    : "bg-[var(--warn-soft)] text-[var(--warn)]"
                }`}
              >
                {funded ? "Funded" : "Not funded yet"}
              </span>
            }
          />

          <p className="mt-6 text-xs font-medium text-[var(--fg-muted)]">
            Balance
          </p>
          <p className="mt-1 font-mono text-4xl font-bold tracking-tight text-[var(--fg)]">
            {fmtUsdc(embeddedRaw as bigint | undefined)}
            <span className="ml-2 text-base font-semibold text-[var(--data)]">
              USDC
            </span>
          </p>

          <div className="mt-6 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qr}
                alt="QR code of your VibeFlow wallet address"
                width={112}
                height={112}
                className="shrink-0 rounded-2xl border border-[var(--line)]"
              />
            ) : (
              <div className="h-28 w-28 shrink-0 animate-pulse rounded-2xl bg-[var(--glass-strong)]" />
            )}
            <div className="min-w-0 flex-1">
              <p className="vf-label">Wallet address</p>
              <p className="break-all font-mono text-[13px] leading-relaxed text-[var(--fg)]">
                {embeddedAddress}
              </p>
              <button
                type="button"
                onClick={copyAddress}
                className="vf-btn-ghost pressable mt-3 min-h-[44px]"
              >
                {copied ? "Copied" : "Copy address"}
              </button>
            </div>
          </div>

          <p className="mt-5 text-[13px] leading-relaxed text-[var(--fg-muted)]">
            Only send USDC on {networkLabel} to this address. USDC sent on
            another network will not arrive here; use the bridge below for
            that.
          </p>
        </section>

        {/* VibeID claim prompt, gated on the funded state */}
        <section className="vf-card p-6">
          <SectionHeader
            icon={ICONS.badge}
            title={ownedHandle ? "Your VibeID" : "VibeID claim"}
            subtitle={
              ownedHandle
                ? `@${ownedHandle} is registered to this wallet on ${networkLabel}. People can pay you by that handle.`
                : !hasXLinked(user)
                  ? "Without X there is no username and no VibeID. Connect X and your X username becomes your VibeID username."
                  : funded
                  ? "Your wallet is funded, so your VibeID claim is available. Claiming writes your handle onchain and needs a small amount of USDC for the network fee."
                  : "Your VibeID claim is pending. It needs a small amount of USDC in your VibeFlow wallet for the network fee, so add funds first."
            }
            right={
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide ${
                  ownedHandle || (funded && hasXLinked(user))
                    ? "bg-[var(--success-soft)] text-[var(--success)]"
                    : "bg-[var(--glass-strong)] text-[var(--fg-muted)]"
                }`}
              >
                {ownedHandle ? "Claimed" : funded && hasXLinked(user) ? "Available" : "Pending"}
              </span>
            }
          />
          {ownedHandle ? (
            <p className="mt-4 font-mono text-2xl font-bold text-[var(--accent)]">
              @{ownedHandle}
            </p>
          ) : null}
          {!ownedHandle ? (
            <div className="mt-5 empty:hidden">
              <ConnectXPrompt
                compact
                subtitle="Without X there is no username and no VibeID."
              />
            </div>
          ) : null}
          {funded && !ownedHandle && hasXLinked(user) ? (
            <Link
              href={`${ROUTES.SOCIAL_PROFILE}#vibeid-claim`}
              className="vf-btn-primary vf-btn-primary-auto pressable mt-5 min-h-[44px]"
            >
              Claim your VibeID
            </Link>
          ) : null}
        </section>
      </div>

      <div className="flex flex-col gap-5">
        <TransferRoute
          external={external}
          externalRaw={externalRaw as bigint | undefined}
          embeddedAddress={embeddedAddress as Address}
          isTestnet={isTestnet}
          networkLabel={networkLabel}
          onConnectExternal={() => connectWallet()}
          onDisconnectExternal={() => void external?.disconnect()}
          onDone={() => {
            void refetchEmbedded();
            void refetchExternal();
          }}
        />
        <BridgeRoute
          external={external}
          embeddedAddress={embeddedAddress as Address}
          isTestnet={isTestnet}
          networkLabel={networkLabel}
          onConnectExternal={() => connectWallet()}
          onDisconnectExternal={() => void external?.disconnect()}
          onDone={() => void refetchEmbedded()}
        />
      </div>
    </div>
  );
}

/**
 * The external wallet exists only inside this funding section
 * (Haroon, 2026-12-13). When one is connected, both funding cards
 * name it and offer disconnect right here; nowhere else in the app
 * connects or disconnects an external wallet.
 */
function FundingWalletRow({
  external,
  onDisconnectExternal,
}: {
  external: ConnectedWallet;
  onDisconnectExternal: () => void;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-[13px] text-[var(--fg-muted)]">
        Funding from{" "}
        <span className="font-mono font-semibold text-[var(--fg)]">
          {truncateAddress(external.address)}
        </span>
      </p>
      <button
        type="button"
        onClick={onDisconnectExternal}
        className="vf-btn-ghost pressable min-h-[44px]"
      >
        Disconnect
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Route A: transfer from the external wallet on Arc                   */
/* ------------------------------------------------------------------ */

function TransferRoute({
  external,
  externalRaw,
  embeddedAddress,
  isTestnet,
  networkLabel,
  onConnectExternal,
  onDisconnectExternal,
  onDone,
}: {
  external: ConnectedWallet | undefined;
  externalRaw: bigint | undefined;
  embeddedAddress: Address;
  isTestnet: boolean;
  networkLabel: string;
  onConnectExternal: () => void;
  onDisconnectExternal: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [phase, setPhase] = useState<RoutePhase>("idle");
  const [hash, setHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const amountOk = validAmount(amount);
  const overBalance =
    amountOk &&
    externalRaw !== undefined &&
    parseUnits(amount.trim(), USDC_DECIMALS) > externalRaw;
  const busy = phase === "waiting" || phase === "confirming";

  const confirm = async () => {
    if (!external || !amountOk) return;
    setPhase("waiting");
    setError(null);
    setHash(null);
    try {
      await external.switchChain(isTestnet ? arcTestnet.id : arc.id);
      const provider = await external.getEthereumProvider();
      const txHash = await transferUsdcOnArc({
        provider,
        from: external.address as Address,
        to: embeddedAddress,
        amount: amount.trim(),
        isTestnet,
      });
      setHash(txHash);
      setPhase("confirming");
      const status = await waitForArcReceipt(txHash, isTestnet);
      if (status !== "success") {
        throw new Error("The transfer reverted onchain. Nothing moved.");
      }
      setPhase("done");
      onDone();
    } catch (err) {
      setError(fundingErrorText(err));
      setPhase("failed");
    }
  };

  return (
    <section className="vf-card p-6">
      <SectionHeader
        icon={ICONS.send}
        title={`Transfer from your wallet on ${networkLabel}`}
        subtitle="Move USDC from MetaMask (or another connected wallet) straight into your VibeFlow wallet."
      />
      {external && !busy ? (
        <FundingWalletRow
          external={external}
          onDisconnectExternal={onDisconnectExternal}
        />
      ) : null}

      {!external ? (
        <>
          <p className="mt-5 text-sm leading-relaxed text-[var(--fg-muted)]">
            No external wallet is connected. Connect MetaMask to transfer
            from it. Receiving by address or QR above works without it.
          </p>
          <button
            type="button"
            onClick={onConnectExternal}
            className="vf-btn-primary pressable mt-5"
          >
            Connect MetaMask
          </button>
        </>
      ) : phase === "review" || busy ? (
        <div className="mt-5 flex flex-col gap-4">
          <ReviewRows
            rows={[
              [
                "Amount",
                <span key="a" className="font-mono">
                  {amount.trim()} USDC
                </span>,
              ],
              ["From", truncateAddress(external.address)],
              ["To", truncateAddress(embeddedAddress)],
              ["Network", networkLabel],
            ]}
          />
          {phase === "waiting" ? (
            <StatusNote tone="info">
              Check the transfer, then confirm it in your wallet.
            </StatusNote>
          ) : phase === "confirming" ? (
            <StatusNote tone="info">
              Sent. Waiting for {networkLabel} to confirm...
            </StatusNote>
          ) : (
            <>
              <button
                type="button"
                onClick={confirm}
                className="vf-btn-primary pressable"
              >
                Confirm in wallet
              </button>
              <button
                type="button"
                onClick={() => setPhase("idle")}
                className="vf-btn-ghost pressable min-h-[44px] self-start"
              >
                Back
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          {phase === "done" ? (
            <StatusNote tone="success">
              Done. {amount.trim()} USDC is in your VibeFlow wallet.{" "}
              {hash ? (
                <a
                  href={arcExplorerTx(isTestnet, hash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  View transaction
                </a>
              ) : null}
            </StatusNote>
          ) : null}
          {phase === "failed" && error ? (
            <StatusNote tone="danger">{error}</StatusNote>
          ) : null}

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="transfer-amount" className="vf-label">
                Amount
              </label>
              <span className="text-xs text-[var(--fg-faint)]">
                {truncateAddress(external.address)} holds{" "}
                <span className="font-mono">{fmtUsdc(externalRaw)}</span>{" "}
                USDC on {networkLabel}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                id="transfer-amount"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`vf-input flex-1 font-mono ${overBalance ? "vf-input-error" : ""}`}
                aria-invalid={overBalance}
              />
              <button
                type="button"
                disabled={externalRaw === undefined || externalRaw === 0n}
                onClick={() =>
                  externalRaw !== undefined &&
                  setAmount(formatUnits(externalRaw, USDC_DECIMALS))
                }
                className="vf-btn-ghost pressable min-h-[44px] shrink-0 disabled:opacity-50"
              >
                Max
              </button>
            </div>
            {overBalance ? (
              <p className="mt-2 text-[13px] text-[var(--danger)]">
                That is more than this wallet holds on {networkLabel}.
              </p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={!amountOk || overBalance}
            onClick={() => {
              setError(null);
              setPhase("review");
            }}
            className="vf-btn-primary pressable"
          >
            Review transfer
          </button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Route B: bridge in from another chain                               */
/* ------------------------------------------------------------------ */

const BRIDGE_STEP_LABELS: Record<BridgeStepName, string> = {
  approve: "Approve USDC on the source chain",
  burn: "Burn USDC on the source chain",
  fetchAttestation: "Circle attestation",
  mint: "Mint to your VibeFlow wallet",
};

function BridgeRoute({
  external,
  embeddedAddress,
  isTestnet,
  networkLabel,
  onConnectExternal,
  onDisconnectExternal,
  onDone,
}: {
  external: ConnectedWallet | undefined;
  embeddedAddress: Address;
  isTestnet: boolean;
  networkLabel: string;
  onConnectExternal: () => void;
  onDisconnectExternal: () => void;
  onDone: () => void;
}) {
  const sources = isTestnet ? BRIDGE_SOURCES_TESTNET : BRIDGE_SOURCES_MAINNET;
  const [sourceId, setSourceId] = useState(sources[0].id);
  const [amount, setAmount] = useState("");
  const [phase, setPhase] = useState<RoutePhase>("idle");
  const [estimate, setEstimate] = useState<BridgeEstimate | null>(null);
  const [stepsDone, setStepsDone] = useState<BridgeStepName[]>([]);
  const [burnHash, setBurnHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Raw Bridge Kit result of a bridge that failed part-way, used by Retry.
  const [resumable, setResumable] = useState<unknown>(null);

  // Keep the source selection valid when the network flips.
  useEffect(() => {
    if (!sources.some((s) => s.id === sourceId)) {
      setSourceId(sources[0].id);
      setPhase("idle");
      setEstimate(null);
    }
  }, [sources, sourceId]);

  const source = useMemo(
    () => sources.find((s) => s.id === sourceId) ?? sources[0],
    [sources, sourceId],
  );
  const amountOk = validAmount(amount) && Number(amount) >= 1;
  const busy =
    phase === "estimating" || phase === "waiting" || phase === "confirming";

  const review = async () => {
    if (!external || !amountOk) return;
    setPhase("estimating");
    setError(null);
    try {
      const provider = await external.getEthereumProvider();
      const est = await estimateBridgeIn({
        provider,
        sourceChainId: source.id,
        recipient: embeddedAddress,
        amount: amount.trim(),
        isTestnet,
      });
      setEstimate(est);
      setPhase("review");
    } catch (err) {
      setError(fundingErrorText(err));
      setPhase("failed");
    }
  };

  const handleStep = (step: BridgeStepName, txHash?: string) => {
    setStepsDone((prev) => (prev.includes(step) ? prev : [...prev, step]));
    if (step === "burn" && txHash) setBurnHash(txHash);
    if (step === "burn") setPhase("confirming");
  };

  const finishBridge = (outcome: BridgeOutcome) => {
    const burn = outcome.steps.find((s) => s.name === "burn");
    if (burn?.txHash) setBurnHash(burn.txHash);
    if (outcome.state !== "success") {
      setResumable(outcome.resumable);
      throw new Error(
        "The bridge did not finish. If USDC left your wallet, it is still on its way or recoverable. You can retry to resume from where it stopped.",
      );
    }
    setResumable(null);
    setPhase("done");
    onDone();
  };

  const confirm = async () => {
    if (!external || !amountOk) return;
    setPhase("waiting");
    setError(null);
    setStepsDone([]);
    setBurnHash(null);
    setResumable(null);
    try {
      const provider = await external.getEthereumProvider();
      const outcome = await executeBridgeIn({
        provider,
        sourceChainId: source.id,
        recipient: embeddedAddress,
        amount: amount.trim(),
        isTestnet,
        onStep: handleStep,
      });
      finishBridge(outcome);
    } catch (err) {
      setError(fundingErrorText(err));
      setPhase("failed");
    }
  };

  // Resume a failed bridge from where it stopped instead of starting over.
  const retry = async () => {
    if (!external || resumable === null) return;
    setPhase(burnHash ? "confirming" : "waiting");
    setError(null);
    try {
      const provider = await external.getEthereumProvider();
      const outcome = await retryBridgeIn({
        provider,
        resumable,
        onStep: handleStep,
      });
      finishBridge(outcome);
    } catch (err) {
      setError(fundingErrorText(err));
      setPhase("failed");
    }
  };

  const received =
    estimate !== null
      ? Math.max(0, Number(amount) - estimate.totalFeeUsdc)
      : null;

  return (
    <section className="vf-card p-6">
      <SectionHeader
        icon={ICONS.bridge}
        title="Bridge from another chain"
        subtitle={`Bring USDC from another chain into your VibeFlow wallet on ${networkLabel}, through Circle CCTP. Circle mints it to your address, so your VibeFlow wallet needs no gas first.`}
      />
      {external && !busy ? (
        <FundingWalletRow
          external={external}
          onDisconnectExternal={onDisconnectExternal}
        />
      ) : null}

      {!external ? (
        <>
          <p className="mt-5 text-sm leading-relaxed text-[var(--fg-muted)]">
            Connect the wallet that holds your USDC on the other chain.
          </p>
          <button
            type="button"
            onClick={onConnectExternal}
            className="vf-btn-primary pressable mt-5"
          >
            Connect wallet
          </button>
        </>
      ) : phase === "review" || busy ? (
        <div className="mt-5 flex flex-col gap-4">
          <ReviewRows
            rows={[
              [
                "You bridge",
                <span key="a" className="font-mono">
                  {amount.trim()} USDC
                </span>,
              ],
              ["From", `${source.label} (${truncateAddress(external.address)})`],
              ["To", `Your VibeFlow wallet on ${networkLabel}`],
              [
                "Estimated fees",
                estimate ? (
                  <span key="f" className="font-mono">
                    {estimate.totalFeeUsdc.toFixed(2)} USDC
                  </span>
                ) : (
                  "Estimating..."
                ),
              ],
              [
                "You receive about",
                received !== null ? (
                  <span key="r" className="font-mono">
                    {received.toFixed(2)} USDC
                  </span>
                ) : (
                  "..."
                ),
              ],
            ]}
          />
          {phase === "estimating" ? (
            <StatusNote tone="info">Getting a live fee estimate...</StatusNote>
          ) : phase === "waiting" || phase === "confirming" ? (
            <>
              <ul className="flex flex-col gap-2">
                {(Object.keys(BRIDGE_STEP_LABELS) as BridgeStepName[]).map(
                  (step) => {
                    const doneStep = stepsDone.includes(step);
                    return (
                      <li
                        key={step}
                        className="flex items-center gap-2.5 text-sm"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            doneStep
                              ? "bg-[var(--success-soft)] text-[var(--success)]"
                              : "bg-[var(--glass-strong)] text-[var(--fg-faint)]"
                          }`}
                          aria-hidden="true"
                        >
                          {doneStep ? "✓" : "·"}
                        </span>
                        <span
                          className={
                            doneStep
                              ? "text-[var(--fg)]"
                              : "text-[var(--fg-muted)]"
                          }
                        >
                          {BRIDGE_STEP_LABELS[step]}
                        </span>
                      </li>
                    );
                  },
                )}
              </ul>
              <StatusNote tone="info">
                {phase === "waiting"
                  ? "Confirm in your wallet. There can be two prompts: approve, then burn."
                  : "Burn confirmed. Circle is attesting and minting to your VibeFlow wallet."}
              </StatusNote>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={confirm}
                className="vf-btn-primary pressable"
              >
                Confirm bridge
              </button>
              <button
                type="button"
                onClick={() => setPhase("idle")}
                className="vf-btn-ghost pressable min-h-[44px] self-start"
              >
                Back
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          {phase === "done" ? (
            <StatusNote tone="success">
              Bridge complete. The USDC is in your VibeFlow wallet on{" "}
              {networkLabel}.{" "}
              {burnHash ? (
                <a
                  href={source.explorerTx + burnHash}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  View source transaction
                </a>
              ) : null}
            </StatusNote>
          ) : null}
          {phase === "failed" && error ? (
            <StatusNote tone="danger">
              {error}{" "}
              {burnHash ? (
                <a
                  href={source.explorerTx + burnHash}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  View source transaction
                </a>
              ) : null}
            </StatusNote>
          ) : null}
          {phase === "failed" && resumable !== null ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={retry}
                className="vf-btn-primary pressable"
              >
                Retry bridge
              </button>
              <button
                type="button"
                onClick={() => {
                  setResumable(null);
                  setError(null);
                  setPhase("idle");
                }}
                className="vf-btn-ghost pressable min-h-[44px]"
              >
                Start over
              </button>
            </div>
          ) : null}

          <div>
            <span className="vf-label">From chain</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Bridge source chain">
              {sources.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === sourceId}
                  onClick={() => setSourceId(s.id)}
                  className={`min-h-[44px] rounded-full border px-4 text-sm font-semibold pressable ${
                    s.id === sourceId
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]"
                      : "border-[var(--line)] bg-[var(--bg-raised)] text-[var(--fg-muted)]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="bridge-amount" className="vf-label">
                Amount
              </label>
              <span className="text-xs text-[var(--fg-faint)]">
                Minimum 1 USDC, fees come out of the bridged amount
              </span>
            </div>
            <input
              id="bridge-amount"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="vf-input w-full font-mono"
            />
          </div>

          <button
            type="button"
            disabled={!amountOk}
            onClick={review}
            className="vf-btn-primary pressable"
          >
            Review bridge
          </button>
        </div>
      )}
    </section>
  );
}
