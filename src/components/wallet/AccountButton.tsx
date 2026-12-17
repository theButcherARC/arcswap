"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { Button } from "@/components/ui/Button";
import { ROUTES } from "@/constants/routes";
import { truncateAddress } from "@/utils/address";
import { useArcNetwork } from "@/hooks/useArcNetwork";
import { authClient } from "@/lib/auth-client";

/**
 * Top bar account chip (Haroon, 2026-12-13). There is no Connect
 * Wallet surface anywhere in VibeFlow: entry is Sign in, and the
 * wallet is the embedded VibeFlow wallet created at sign-in. An
 * external wallet connects only inside Add funds, as a funding
 * source, so this chip never offers to connect or disconnect one.
 *
 * States:
 * - Signed out (should not normally appear inside the wall):
 *   Sign in, leading to /welcome.
 * - Signed in without an embedded wallet yet: Create wallet,
 *   leading to Add funds where creation lives.
 * - Signed in: the embedded address chip with Copy address,
 *   Add funds, Account security, and Sign out.
 * - Password session only (Phase C2): the account name chip with
 *   Account security, Sign in with X or Google (the wallet layer
 *   that signs payments), and Sign out.
 */
export function AccountButton() {
  const { ready, authenticated, logout } = usePrivy();
  const { data: passwordSession } = authClient.useSession();
  const passwordUser = passwordSession?.user as
    | { id: string; name?: string; email?: string; username?: string; vibeId?: string }
    | undefined;
  const { wallets } = useWallets();
  const { isCorrectNetwork, isSwitching, switchToArc } = useArcNetwork();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address;

  // The account menu closes on any outside press or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const handleCopyAddress = async () => {
    if (!embeddedAddress) return;
    try {
      await navigator.clipboard.writeText(embeddedAddress);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setMenuOpen(false);
      }, 1200);
    } catch {
      setMenuOpen(false);
    }
  };

  if (!authenticated && passwordUser?.id) {
    const label =
      passwordUser.vibeId ??
      passwordUser.username ??
      passwordUser.name ??
      "Account";
    return (
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="flex min-h-[36px] items-center gap-2 border border-[var(--line)] bg-[var(--glass)] px-3.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
        >
          <span className="h-1.5 w-1.5 bg-[var(--warn)]" aria-hidden="true" />
          @{label.replace(/^@/, "")}
        </button>
        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 top-full z-50 mt-2 w-56 animate-pop-in border border-[var(--line)] bg-white p-1.5 text-left shadow-[0_8px_24px_color-mix(in_srgb,var(--fg)_10%,transparent)] [transform-origin:top_right]"
          >
            <Link
              role="menuitem"
              href={ROUTES.SECURITY}
              onClick={() => setMenuOpen(false)}
              className="block w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
            >
              Account security
            </Link>
            <Link
              role="menuitem"
              href={ROUTES.WELCOME}
              onClick={() => setMenuOpen(false)}
              className="block w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
            >
              Sign in with X or Google to sign payments
            </Link>
            <button
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void authClient.signOut().then(() => {
                  window.location.href = ROUTES.HOME;
                });
              }}
              className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
            >
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (!authenticated) {
    return (
      <Link href={ROUTES.WELCOME}>
        <Button variant="primary" size="sm" isLoading={!ready}>
          Sign in
        </Button>
      </Link>
    );
  }

  if (!embeddedAddress) {
    return (
      <Link href={ROUTES.ADD_FUNDS}>
        <Button variant="primary" size="sm" isLoading={!ready}>
          Create wallet
        </Button>
      </Link>
    );
  }

  if (!isCorrectNetwork) {
    return (
      <Button
        variant="danger"
        size="sm"
        isLoading={isSwitching}
        onClick={switchToArc}
      >
        Switch Network
      </Button>
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setMenuOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="flex items-center gap-2 border border-[var(--line)] bg-[var(--glass)] px-3.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
      >
        <span className="h-1.5 w-1.5 bg-[var(--success)]" aria-hidden="true" />
        {truncateAddress(embeddedAddress)}
      </button>
      {menuOpen ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-48 animate-pop-in border border-[var(--line)] bg-white p-1.5 text-left shadow-[0_8px_24px_color-mix(in_srgb,var(--fg)_10%,transparent)] [transform-origin:top_right]"
        >
          <button
            role="menuitem"
            onClick={handleCopyAddress}
            className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
          >
            {copied ? "Copied" : "Copy address"}
          </button>
          <Link
            role="menuitem"
            href={ROUTES.ADD_FUNDS}
            onClick={() => setMenuOpen(false)}
            className="block w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
          >
            Add funds
          </Link>
          <Link
            role="menuitem"
            href={ROUTES.SECURITY}
            onClick={() => setMenuOpen(false)}
            className="block w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
          >
            Account security
          </Link>
          <button
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              void logout();
            }}
            className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] pressable"
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
