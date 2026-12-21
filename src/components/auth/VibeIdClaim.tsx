"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import {
  useAccount,
  useChainId,
  usePublicClient,
  useReadContract,
  useWriteContract,
} from "wagmi";
import { erc20Abi, formatUnits, isAddress, type Address } from "viem";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { ConnectXPrompt } from "@/components/auth/ConnectXPrompt";
import { requireVibeId, xUsernameOf } from "@/lib/access";
import { authFetch } from "@/lib/appFetch";
import { usePasswordOnlySession } from "@/hooks/usePasswordOnlySession";
import { ROUTES } from "@/constants/routes";
import { USDC_ADDRESS, arcExplorerTx } from "@/lib/funding";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import {
  estimateRegistryFeeUsdc,
  handleOfAddress,
  handleShapeError,
  handleVariants,
  isHandleAvailable,
  isTestnetChain,
  networkLabel,
  normalizeTypedHandle,
  registryAddress,
  registryErrorText,
  suggestHandleFromX,
  targetChainId,
} from "@/services/vibeIdService";

/**
 * VibeID claim (Phase D).
 *
 * Turns "signed in with X" into "owns a VibeID onchain". The
 * default handle is the X username normalized to registry rules;
 * the user sees and confirms the exact handle in a one-card
 * review before signing, and can freely choose another. The
 * embedded VibeFlow wallet signs, never a funding wallet. The
 * claim registers on the network the switcher is on, stated in
 * the UI, so Arc Testnet is the rehearsal and Arc is the real
 * claim. An unfunded wallet keeps the claim pending with the
 * Add funds path; no free claim is promised.
 */

const badgeIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
  </svg>
);

function Note({ tone, children }: { tone: "ok" | "error" | "info"; children: React.ReactNode }) {
  const styles =
    tone === "ok"
      ? "bg-[var(--success-soft)] text-[var(--success)]"
      : tone === "error"
        ? "bg-[var(--danger-soft)] text-[var(--danger)]"
        : "bg-[var(--accent-soft)] text-[var(--fg)]";
  return <p className={`mt-4 rounded-2xl px-4 py-3 text-sm leading-relaxed ${styles}`}>{children}</p>;
}

function ReviewRows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div className="vf-card-sub divide-y divide-[var(--line)] px-4">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm text-[var(--fg-muted)]">{label}</span>
          <span className="min-w-0 truncate text-right text-sm font-semibold text-[var(--fg)]">{value}</span>
        </div>
      ))}
    </div>
  );
}

type Availability = "idle" | "checking" | "available" | "taken" | "unknown";

export function VibeIdClaimCard() {
  const { ready, authenticated, user } = usePrivy();
  const { wallets } = useWallets();
  const passwordOnly = usePasswordOnlySession();
  const chainId = useChainId();
  const target = targetChainId(chainId);
  const testnet = isTestnetChain(target);
  const label = networkLabel(target);
  const publicClient = usePublicClient({ chainId: target });
  const { address: activeAddress } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address as Address | undefined;
  const gate = requireVibeId(user, { authenticated });
  const xUsername = xUsernameOf(user);
  const suggestion = useMemo(
    () => (xUsername ? suggestHandleFromX(xUsername) : ""),
    [xUsername],
  );

  const [input, setInput] = useState("");
  const [touched, setTouched] = useState(false);
  // The X username is the ready choice; changing the name is a
  // quiet optional path, never a form the user must fill.
  const [changingName, setChangingName] = useState(false);
  const [availability, setAvailability] = useState<Availability>("idle");
  const [variants, setVariants] = useState<string[]>([]);
  const [feeText, setFeeText] = useState<string | null>(null);
  const [feeRaw18, setFeeRaw18] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<"idle" | "signing" | "confirming">("idle");
  const [error, setError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<{ handle: string; hash: string } | null>(null);
  const checkSeq = useRef(0);

  useEffect(() => {
    if (!touched && suggestion) setInput(suggestion);
  }, [suggestion, touched]);

  const suggestionUsable = suggestion && !handleShapeError(suggestion);
  const handle = changingName || !suggestionUsable
    ? normalizeTypedHandle(input)
    : suggestion;
  const shapeError = handle ? handleShapeError(handle) : null;

  const { data: ownedHandle, refetch: refetchOwned } = useReadContract({
    address: registryAddress(target),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: target,
    query: { enabled: !!embeddedAddress },
  });

  const { data: balanceRaw } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: target,
    query: { enabled: !!embeddedAddress, refetchInterval: 15000 },
  });
  const balance6 = balanceRaw ?? 0n;
  const fee6 = feeRaw18 === null ? null : feeRaw18 / 10n ** 12n;
  const funded = balance6 > 0n && (fee6 === null || balance6 > fee6);

  // Availability, debounced, against the registry on the target network.
  useEffect(() => {
    if (!publicClient || !handle || shapeError || ownedHandle) {
      setAvailability("idle");
      setVariants([]);
      return;
    }
    const seq = ++checkSeq.current;
    setAvailability("checking");
    const timer = setTimeout(async () => {
      try {
        const available = await isHandleAvailable(publicClient, target, handle);
        if (checkSeq.current !== seq) return;
        if (available) {
          setAvailability("available");
          setVariants([]);
        } else {
          setAvailability("taken");
          const options = handleVariants(handle);
          const checks = await Promise.all(
            options.map(async (option) => ({
              option,
              free: await isHandleAvailable(publicClient, target, option).catch(() => false),
            })),
          );
          if (checkSeq.current !== seq) return;
          setVariants(checks.filter((c) => c.free).map((c) => c.option));
        }
      } catch {
        if (checkSeq.current === seq) setAvailability("unknown");
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [publicClient, target, handle, shapeError, ownedHandle]);

  // Live fee estimate for the review card.
  useEffect(() => {
    let cancelled = false;
    if (!publicClient || !embeddedAddress || !handle || shapeError || availability !== "available") {
      setFeeText(null);
      setFeeRaw18(null);
      return;
    }
    estimateRegistryFeeUsdc(publicClient, target, embeddedAddress, "register", [handle]).then(
      (estimate) => {
        if (cancelled) return;
        setFeeText(estimate?.feeText ?? null);
        setFeeRaw18(estimate?.feeRaw18 ?? null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [publicClient, target, embeddedAddress, handle, shapeError, availability]);

  const claim = useCallback(async () => {
    if (!publicClient || !embeddedAddress || !handle) return;
    setError(null);
    if (!activeAddress || activeAddress.toLowerCase() !== embeddedAddress.toLowerCase()) {
      setError(
        "Your VibeFlow wallet is not the active signer right now. Sign in again with X or Google, then claim.",
      );
      return;
    }
    setBusy("signing");
    try {
      // Simulate before signing, so a taken handle fails here with
      // plain copy, never at the wallet.
      await publicClient.simulateContract({
        account: embeddedAddress,
        address: registryAddress(target),
        abi: VIBE_ID_REGISTRY_ABI,
        functionName: "register",
        args: [handle],
      });
      const hash = await writeContractAsync({
        chainId: target,
        address: registryAddress(target),
        abi: VIBE_ID_REGISTRY_ABI,
        functionName: "register",
        args: [handle],
      });
      setBusy("confirming");
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        timeout: 120_000,
      });
      if (receipt.status !== "success") {
        throw new Error("reverted");
      }
      const owned = await handleOfAddress(publicClient, target, embeddedAddress);
      if (owned !== handle) {
        throw new Error("unconfirmed");
      }
      // Cache for display and password sign-in; the registry stays
      // the truth, so a cache failure never un-claims the handle.
      await authFetch("/api/account/vibeid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle, chainId: target, txHash: hash }),
      }).catch(() => null);
      setClaimed({ handle, hash });
      void refetchOwned();
    } catch (err) {
      setError(
        err instanceof Error && err.message === "unconfirmed"
          ? "The transaction confirmed but the registry read did not match yet. Refresh in a minute; your claim is onchain."
          : registryErrorText(err, handle),
      );
      setAvailability("idle");
    } finally {
      setBusy("idle");
    }
  }, [publicClient, embeddedAddress, activeAddress, handle, target, writeContractAsync, refetchOwned]);

  if (!ready) {
    return (
      <section id="vibeid-claim" className="vf-card scroll-mt-24 p-6" aria-busy="true">
        <div className="h-5 w-44 animate-pulse rounded bg-[var(--glass-strong)]" />
        <p className="mt-4 text-sm text-[var(--fg-muted)]">Loading your VibeID claim...</p>
      </section>
    );
  }

  if (passwordOnly) {
    return (
      <section id="vibeid-claim" className="vf-card scroll-mt-24 p-6">
        <SectionHeader
          icon={badgeIcon}
          title="Claim your VibeID"
          subtitle="Without X there is no username and no VibeID. Sign in with X to get your VibeID username."
        />
      </section>
    );
  }

  if (!gate.allowed) {
    return (
      <section id="vibeid-claim" className="vf-card scroll-mt-24 p-6">
        <SectionHeader
          icon={badgeIcon}
          title="Claim your VibeID"
          subtitle="Without X there is no username and no VibeID. Connect X and your X username becomes your VibeID username."
        />
        <div className="mt-5">
          <ConnectXPrompt compact />
        </div>
      </section>
    );
  }

  const owned = claimed?.handle ?? (ownedHandle || null);

  return (
    <section id="vibeid-claim" className="vf-card scroll-mt-24 p-6">
      <SectionHeader
        icon={badgeIcon}
        title={owned ? "Your VibeID" : "Claim your VibeID"}
        subtitle={
          owned
            ? `Your handle is registered on ${label}. People can pay you by @${owned} instead of a raw address.`
            : `Your handle, registered onchain on ${label}. People pay you by name instead of a raw address.`
        }
        right={
          <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--glass-strong)] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
            {label}
          </span>
        }
      />

      {owned ? (
        <div className="mt-5 flex flex-col gap-4">
          <div className="vf-card-sub px-4 py-3">
            <p className="font-mono text-lg font-bold text-[var(--accent)]">@{owned}</p>
            <p className="mt-0.5 text-xs text-[var(--fg-faint)]">
              Registered to your VibeFlow wallet on {label}. One handle per
              wallet, and it does not change once claimed.
            </p>
          </div>
          {claimed ? (
            <Note tone="ok">
              Claimed. @{claimed.handle} is yours on {label}.{" "}
              <a
                href={arcExplorerTx(testnet, claimed.hash)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline"
              >
                View transaction
              </a>
            </Note>
          ) : null}
          {testnet ? (
            <Note tone="info">
              This is the Arc Testnet rehearsal handle. Switch the network to Arc
              to claim your real VibeID.
            </Note>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          {!changingName && suggestionUsable ? (
            <div className="vf-card-sub px-4 py-4 text-center">
              <p className="text-sm text-[var(--fg-muted)]">
                Your VibeID username is your X username
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--accent)]">
                @{suggestion}
              </p>
              {xUsername && suggestion !== xUsername.toLowerCase() ? (
                <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-[var(--fg-faint)]">
                  Handles use lowercase letters, numbers and underscores, so
                  @{xUsername} becomes @{suggestion} exactly as shown.
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setChangingName(true);
                  setTouched(true);
                  setInput(suggestion);
                  setError(null);
                }}
                className="mt-2 min-h-[44px] px-3 text-sm font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--accent)]"
              >
                Use a different name (optional)
              </button>
              <p className="text-xs text-[var(--fg-faint)]">
                You can change the name before claiming if you want. Once
                claimed, your VibeID does not change.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="vibeid-handle" className="vf-label">
                Your handle
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold text-[var(--fg-faint)]">
                  @
                </span>
                <input
                  id="vibeid-handle"
                  value={input}
                  onChange={(e) => {
                    setTouched(true);
                    setInput(e.target.value);
                    setError(null);
                  }}
                  placeholder="your_handle"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  className="vf-input min-h-[44px] w-full py-3.5 pl-9 pr-4"
                />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
                3 to 30 characters, lowercase letters, numbers and underscores.
                {handle && !shapeError ? (
                  <>
                    {" "}
                    Exact handle:{" "}
                    <span className="font-mono font-semibold text-[var(--fg)]">@{handle}</span>
                  </>
                ) : null}
              </p>
              {suggestionUsable ? (
                <button
                  type="button"
                  onClick={() => {
                    setChangingName(false);
                    setError(null);
                  }}
                  className="min-h-[44px] text-sm font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--accent)]"
                >
                  Use my X username @{suggestion} instead
                </button>
              ) : null}
            </div>
          )}

          {shapeError ? <Note tone="error">{shapeError}</Note> : null}
          {!shapeError && availability === "checking" ? (
            <p className="text-sm text-[var(--fg-muted)]">Checking @{handle} on {label}...</p>
          ) : null}
          {!shapeError && availability === "available" ? (
            <Note tone="ok">@{handle} is available on {label}.</Note>
          ) : null}
          {!shapeError && availability === "taken" ? (
            <div>
              <Note tone="error">
                @{handle} is already taken on {label}. The handle is a name, not
                a copy of X, so pick any name you like.
              </Note>
              {variants.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {variants.map((variant) => (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => {
                        setChangingName(true);
                        setTouched(true);
                        setInput(variant);
                        setError(null);
                      }}
                      className="vf-btn-ghost pressable min-h-[44px]"
                    >
                      @{variant}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {!shapeError && availability === "unknown" ? (
            <Note tone="error">
              Could not check that handle right now. Check your connection and
              type it again.
            </Note>
          ) : null}

          {!funded && embeddedAddress ? (
            <Note tone="info">
              Your claim is pending. Claiming writes your handle onchain and
              needs a tiny amount of USDC in your VibeFlow wallet for the
              network fee, so add funds first.{" "}
              <Link href={ROUTES.ADD_FUNDS} className="font-semibold text-[var(--accent)] underline">
                Add funds
              </Link>
            </Note>
          ) : null}

          {availability === "available" && embeddedAddress ? (
            <ReviewRows
              rows={[
                ["Handle", `@${handle}`],
                [
                  "Wallet",
                  `${embeddedAddress.slice(0, 6)}...${embeddedAddress.slice(-4)}`,
                ],
                ["Network", label],
                [
                  "Network fee",
                  feeText ? `about ${feeText} USDC` : "a tiny amount of USDC",
                ],
                [
                  "Wallet balance",
                  `${formatUnits(balance6, 6)} USDC`,
                ],
              ]}
            />
          ) : null}

          {error ? <Note tone="error">{error}</Note> : null}

          <button
            type="button"
            disabled={
              busy !== "idle" ||
              availability !== "available" ||
              !funded ||
              !embeddedAddress
            }
            onClick={() => void claim()}
            className="vf-btn-primary pressable min-h-[44px] disabled:cursor-not-allowed"
          >
            {busy === "signing"
              ? "Confirm in your wallet..."
              : busy === "confirming"
                ? "Registering onchain..."
                : handle
                  ? `Claim @${handle} on ${label}`
                  : "Claim your VibeID"}
          </button>
          <p className="text-xs leading-relaxed text-[var(--fg-faint)]">
            One handle per wallet, and it stays yours even if your X username
            changes later. Your VibeFlow wallet signs; a funding wallet never does.
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * Move-handle surface for Account security (Phase D). Renders the
 * updateAddress path only when the embedded wallet owns a handle
 * on the active network; releaseHandle is never surfaced.
 */
export function VibeIdMoveCard() {
  const { ready, authenticated } = usePrivy();
  const { wallets } = useWallets();
  const passwordOnly = usePasswordOnlySession();
  const chainId = useChainId();
  const target = targetChainId(chainId);
  const testnet = isTestnetChain(target);
  const label = networkLabel(target);
  const publicClient = usePublicClient({ chainId: target });
  const { address: activeAddress } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address as Address | undefined;

  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState<"idle" | "signing" | "confirming">("idle");
  const [error, setError] = useState<string | null>(null);
  const [movedHash, setMovedHash] = useState<string | null>(null);

  const { data: ownedHandle, refetch: refetchOwned } = useReadContract({
    address: registryAddress(target),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: target,
    query: { enabled: !!embeddedAddress },
  });

  if (!ready || passwordOnly || !authenticated) return null;

  const dest = destination.trim();
  const destValid = isAddress(dest);
  const destIsSelf =
    destValid &&
    embeddedAddress &&
    dest.toLowerCase() === embeddedAddress.toLowerCase();

  async function move() {
    if (!publicClient || !embeddedAddress || !ownedHandle || !destValid) return;
    setError(null);
    if (!activeAddress || activeAddress.toLowerCase() !== embeddedAddress.toLowerCase()) {
      setError(
        "Your VibeFlow wallet is not the active signer right now. Sign in again with X or Google, then move your VibeID.",
      );
      return;
    }
    setBusy("signing");
    try {
      const destHandle = await handleOfAddress(
        publicClient,
        target,
        dest as Address,
      );
      if (destHandle) {
        setError(
          `That wallet already owns @${destHandle}, so it cannot receive another handle.`,
        );
        return;
      }
      await publicClient.simulateContract({
        account: embeddedAddress,
        address: registryAddress(target),
        abi: VIBE_ID_REGISTRY_ABI,
        functionName: "updateAddress",
        args: [ownedHandle, dest as Address],
      });
      const hash = await writeContractAsync({
        chainId: target,
        address: registryAddress(target),
        abi: VIBE_ID_REGISTRY_ABI,
        functionName: "updateAddress",
        args: [ownedHandle, dest as Address],
      });
      setBusy("confirming");
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        timeout: 120_000,
      });
      if (receipt.status !== "success") throw new Error("reverted");
      setMovedHash(hash);
      void refetchOwned();
    } catch (err) {
      setError(registryErrorText(err, ownedHandle));
    } finally {
      setBusy("idle");
    }
  }

  return (
    <section className="vf-card p-5 sm:p-7">
      <SectionHeader
        icon={badgeIcon}
        title="Move your VibeID"
        subtitle={
          ownedHandle
            ? `Move @${ownedHandle} to another wallet you own, on ${label}. The handle stays the same; only the wallet changes.`
            : `You have no VibeID handle on ${label} yet. Claim it on your profile first.`
        }
      />
      {ownedHandle ? (
        <div className="mt-5 flex flex-col gap-4">
          <div>
            <label htmlFor="vibeid-move-destination" className="vf-label">
              New wallet address
            </label>
            <input
              id="vibeid-move-destination"
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                setError(null);
              }}
              placeholder="0x..."
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              className="vf-input min-h-[44px] w-full px-4 py-3.5 font-mono"
            />
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
              Warning: after the move, this wallet loses @{ownedHandle} and
              payments by that handle go to the new wallet. Only move it to a
              wallet you control.
            </p>
          </div>
          {dest && !destValid ? (
            <Note tone="error">That is not a valid wallet address.</Note>
          ) : null}
          {destIsSelf ? (
            <Note tone="error">That is this wallet already. Paste a different wallet you own.</Note>
          ) : null}
          {error ? <Note tone="error">{error}</Note> : null}
          {movedHash ? (
            <Note tone="ok">
              Moved. @{ownedHandle} now belongs to the new wallet.{" "}
              <a
                href={arcExplorerTx(testnet, movedHash)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline"
              >
                View transaction
              </a>
            </Note>
          ) : (
            <button
              type="button"
              disabled={busy !== "idle" || !destValid || Boolean(destIsSelf)}
              onClick={() => void move()}
              className="vf-btn-primary pressable min-h-[44px] disabled:cursor-not-allowed"
            >
              {busy === "signing"
                ? "Confirm in your wallet..."
                : busy === "confirming"
                  ? "Moving onchain..."
                  : `Move @${ownedHandle}`}
            </button>
          )}
        </div>
      ) : (
        <Link
          href={`${ROUTES.SOCIAL_PROFILE}#vibeid-claim`}
          className="vf-btn-ghost pressable mt-5 min-h-[44px]"
        >
          Go to your profile
        </Link>
      )}
    </section>
  );
}
