"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLinkAccount, usePrivy, useWallets } from "@privy-io/react-auth";
import { useReadContract } from "wagmi";
import type { Address } from "viem";
import { authFetch } from "@/lib/appFetch";
import { hasXLinked, xUsernameOf } from "@/lib/access";
import { ROUTES } from "@/constants/routes";
import { arc } from "@/constants/chains";
import { VIBE_ID_REGISTRY_ABI } from "@/contracts/abis/vibeIdRegistry.abi";
import { registryAddress, suggestHandleFromX } from "@/services/vibeIdService";

/**
 * Identity completion step (Haroon flow, 2026-12-20).
 *
 * Registration via Google or email does happen. After sign-in,
 * this step shows display name (optional), username coming from
 * X, and Connect X as the primary action. Until X is linked
 * there is no username and no VibeID, and claiming is
 * unavailable; app access itself is not blocked. The prompt
 * returns each session until done, like the password and backup
 * login prompts.
 *
 * Once X connects, the username is the X username and the claim
 * option appears: claim now or later, both fine. Later keeps
 * this prompt returning and the claim card visible on profile
 * and Add funds. X-first signup skips straight to username
 * ready plus the claim option.
 *
 * The trigger has no account-age or seen-before condition: any
 * signed-in account with X linked and no claimed handle on Arc
 * mainnet gets this prompt, old accounts exactly like new ones.
 * The only dismissal is per browser session, so it returns on
 * the next session until the handle is claimed.
 */
export function IdentityPrompt() {
  const { ready, authenticated, user } = usePrivy();
  const { linkTwitter } = useLinkAccount();
  const { wallets } = useWallets();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [nameSaved, setNameSaved] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const xLinked = hasXLinked(user);
  const xUsername = xUsernameOf(user);
  const suggested = xUsername ? suggestHandleFromX(xUsername) : "";
  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address as Address | undefined;

  const { data: ownedHandle } = useReadContract({
    address: registryAddress(arc.id),
    abi: VIBE_ID_REGISTRY_ABI,
    functionName: "handleOf",
    args: embeddedAddress ? [embeddedAddress] : undefined,
    chainId: arc.id,
    query: { enabled: !!embeddedAddress && xLinked },
  });

  useEffect(() => {
    if (sessionStorage.getItem("vf-identity-prompt-dismissed") === "1") {
      setDismissed(true);
    }
  }, []);

  useEffect(() => {
    if (!ready || !authenticated || xLinked) return;
    let cancelled = false;
    authFetch("/api/profile", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.displayName) setDisplayName(json.displayName);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ready, authenticated, xLinked]);

  if (!ready || !authenticated || dismissed) return null;
  if (pathname === ROUTES.SOCIAL_PROFILE) return null;
  if (xLinked && ownedHandle) return null;
  // Do not flash the claim prompt at a claimed account while the
  // registry read is still loading.
  if (xLinked && embeddedAddress && ownedHandle === undefined) return null;

  const dismiss = () => {
    sessionStorage.setItem("vf-identity-prompt-dismissed", "1");
    setDismissed(true);
  };

  async function saveDisplayName() {
    setSavingName(true);
    try {
      const current = (await authFetch("/api/profile", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : {}))
        .catch(() => ({}))) as { bio?: string; telegram?: string };
      const res = await authFetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          bio: current.bio ?? "",
          telegram: current.telegram ?? "",
        }),
      });
      if (res.ok) setNameSaved(true);
    } catch {
      // Optional field; a failed save never blocks Connect X.
    } finally {
      setSavingName(false);
    }
  }

  const dismissButton = (
    <button
      type="button"
      aria-label="Dismiss for now"
      onClick={dismiss}
      className="pressable flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--fg-faint)] hover:text-[var(--fg)]"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );

  if (!xLinked) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
        <section className="vf-card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold leading-snug text-[var(--fg)]">
                Finish setting up your identity
              </h2>
              <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">
                Your username comes from X. Without X there is no username
                and no VibeID yet.
              </p>
            </div>
            {dismissButton}
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <div>
              <label htmlFor="identity-display-name" className="vf-label">
                Display name (optional)
              </label>
              <div className="flex gap-2">
                <input
                  id="identity-display-name"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setNameSaved(false);
                  }}
                  maxLength={50}
                  placeholder="Your name"
                  className="vf-input min-h-[44px] min-w-0 flex-1 px-3.5 py-3 outline-none"
                />
                <button
                  type="button"
                  disabled={savingName || !displayName.trim()}
                  onClick={() => void saveDisplayName()}
                  className="vf-btn-ghost pressable min-h-[44px] shrink-0 disabled:cursor-not-allowed"
                >
                  {savingName ? "Saving..." : nameSaved ? "Saved" : "Save"}
                </button>
              </div>
            </div>
            <div className="vf-card-sub px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-faint)]">
                Username
              </p>
              <p className="mt-0.5 text-sm text-[var(--fg-muted)]">
                Comes from your X account when you connect it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => linkTwitter()}
              className="vf-btn-primary pressable min-h-[54px] w-full"
            >
              Connect X
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
      <div className="vf-card flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm leading-relaxed text-[var(--fg-muted)]">
          <span className="font-semibold text-[var(--fg)]">
            Claim @{suggested || xUsername} to set it as your VibeID.
          </span>{" "}
          Once claimed, your VibeID does not change. Claim now, or later
          from your profile. Both are fine.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`${ROUTES.SOCIAL_PROFILE}#vibeid-claim`}
            className="vf-btn-primary vf-btn-primary-auto pressable min-h-[44px]"
          >
            Claim now
          </Link>
          <button
            type="button"
            onClick={dismiss}
            className="vf-btn-ghost pressable min-h-[44px]"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
