"use client";

import { useEffect, useRef } from "react";
import { useIdentityToken, usePrivy, useWallets } from "@privy-io/react-auth";
import { useAccount, useConnectors } from "wagmi";
import { useSetActiveWallet } from "@privy-io/wagmi";
import { registerAppTokenGetter } from "@/lib/appFetch";

/**
 * Keeps the app account in step with the Privy session (Phase C1).
 *
 * Three jobs, all invisible:
 * 1. Registers the Privy token getter so authFetch can prove the app
 *    session to API routes. Identity token first (it carries the
 *    linked accounts), access token as the fallback until identity
 *    tokens are enabled in the Privy dashboard.
 * 2. Keeps the embedded VibeFlow wallet as the active wagmi signer
 *    for the whole app (Haroon, 2026-12-13: no Connect Wallet
 *    surface anywhere, the embedded wallet is the app wallet and
 *    default signer). Privy knows the embedded wallet, but the
 *    wagmi bridge does not mark it connected on its own when a
 *    session is restored, so without this every wagmi action dies
 *    with "Connector not connected". It also re-asserts the
 *    embedded wallet if an external wallet connected inside
 *    Add funds became active: the external wallet is a funding
 *    source only and must never silently sign sends. Add funds
 *    talks to the external wallet through its own provider, so
 *    re-asserting the embedded signer does not disturb funding.
 * 3. On login, and whenever the linked accounts change (for example
 *    connecting X from a Google-only account), posts to
 *    /api/account/link so the server creates or refreshes the
 *    mapping record from the verified token.
 */
export function AccountLinker() {
  const { ready, authenticated, user, getAccessToken } = usePrivy();
  const { identityToken } = useIdentityToken();
  const { wallets } = useWallets();
  const { address: activeAddress, isConnecting } = useAccount();
  const connectors = useConnectors();
  const { setActiveWallet } = useSetActiveWallet();
  const lastPosted = useRef<string | null>(null);
  const activationInFlight = useRef(false);

  const embedded = wallets.find((w) => w.walletClientType === "privy");

  // The connectors dependency matters: setActiveWallet silently
  // no-ops until the bridge has synced the embedded wallet's
  // connector into the wagmi config, so a connectors change must
  // re-run this effect.
  useEffect(() => {
    if (!ready || !authenticated || !embedded) return;
    if (isConnecting) return;
    if (
      activeAddress &&
      activeAddress.toLowerCase() === embedded.address.toLowerCase()
    ) {
      return;
    }
    if (activationInFlight.current) return;
    activationInFlight.current = true;
    void setActiveWallet(embedded)
      .catch(() => {
        // A failed activation leaves the previous signer state; the
        // next connectors or wallets change re-runs this effect.
      })
      .finally(() => {
        activationInFlight.current = false;
      });
  }, [
    ready,
    authenticated,
    embedded,
    connectors,
    activeAddress,
    isConnecting,
    setActiveWallet,
  ]);

  useEffect(() => {
    registerAppTokenGetter(async () => {
      if (identityToken) return identityToken;
      return getAccessToken();
    });
    return () => registerAppTokenGetter(null);
  }, [identityToken, getAccessToken]);

  useEffect(() => {
    if (!ready || !authenticated || !user) return;
    const signature =
      user.id +
      "|" +
      user.linkedAccounts
        .map((a) => a.type + ":" + (("username" in a && a.username) || ("email" in a && a.email) || ("address" in a && a.address) || "") + ":" + (("profilePictureUrl" in a && a.profilePictureUrl) || ""))
        .sort()
        .join(",");
    if (lastPosted.current === signature) return;
    lastPosted.current = signature;

    (async () => {
      try {
        const token = identityToken ?? (await getAccessToken());
        if (!token) return;
        await fetch("/api/account/link", {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
        });
      } catch {
        // Linking retries on the next login or link change. The app
        // session itself does not depend on this call succeeding.
        lastPosted.current = null;
      }
    })();
  }, [ready, authenticated, user, identityToken, getAccessToken]);

  return null;
}
