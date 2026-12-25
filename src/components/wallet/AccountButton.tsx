"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { Button } from "@/components/ui/Button";
import { ROUTES } from "@/constants/routes";
import { truncateAddress } from "@/utils/address";
import { useArcNetwork } from "@/hooks/useArcNetwork";
import { authClient } from "@/lib/auth-client";
import { authFetch } from "@/lib/appFetch";
import { useClaimedHandle } from "@/hooks/useClaimedHandle";

/**
 * Top bar profile control (Haroon, 2026-12-18). Like the big
 * apps, identity in the top bar is the person, not the wallet:
 * an avatar button opening a profile menu where every setting
 * lives. The wallet address stays visible inside Add funds and
 * on the profile page, and as the menu header secondary line.
 * There is still no Connect Wallet surface anywhere; entry is
 * Sign in, and an external wallet connects only inside Add
 * funds as a funding source.
 *
 * States:
 * - Signed out: Sign in, leading to /welcome.
 * - Signed in (X or Google): avatar button, profile menu with
 *   Profile, Connected apps, Account security, Add funds, Copy
 *   wallet address, Sign out.
 * - Password session only (Phase C2): the same profile control,
 *   with Sign in with X or Google to sign payments in the menu.
 */

interface Identity {
  name: string | null;
  username: string | null;
  image: string | null;
  claimedHandle: string | null;
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const icons = {
  profile: (
    <svg {...iconProps}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </svg>
  ),
  apps: (
    <svg {...iconProps}>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </svg>
  ),
  security: (
    <svg {...iconProps}>
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  funds: (
    <svg {...iconProps}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  copy: (
    <svg {...iconProps}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  ),
  signIn: (
    <svg {...iconProps}>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 8l4 4-4 4M14 12H3" />
    </svg>
  ),
  signOut: (
    <svg {...iconProps}>
      <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </svg>
  ),
};

function initialsOf(label: string): string {
  const clean = label.replace(/^@/, "").trim();
  if (!clean) return "V";
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function Avatar({
  identity,
  size,
}: {
  identity: Identity | null;
  size: number;
}) {
  const label =
    identity?.name ?? identity?.username ?? identity?.claimedHandle ?? "VibeFlow";
  // Stored X avatar URLs go stale when the picture changes and the
  // old file 404s; the profile page already falls back in stages.
  // Same here: try the larger variant, then the stored URL, then
  // initials. Never a broken image icon.
  const image = identity?.image ?? "";
  const [stage, setStage] = useState(0);
  useEffect(() => {
    setStage(0);
  }, [image]);
  if (image && stage < 2) {
    const src =
      stage === 0 && image.includes("_normal.")
        ? image.replace("_normal.", "_400x400.")
        : image;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() =>
          setStage((current) => (image.includes("_normal.") ? current + 1 : 2))
        }
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-semibold text-[var(--accent-strong)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initialsOf(label)}
    </span>
  );
}

const menuItemClass =
  "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-[var(--fg)] hover:bg-[var(--glass-strong)] focus-visible:bg-[var(--glass-strong)] focus-visible:outline-none pressable";

export function AccountButton() {
  const { ready, authenticated, logout } = usePrivy();
  const { data: passwordSession } = authClient.useSession();
  const passwordUser = passwordSession?.user as
    | { id: string; name?: string; email?: string; username?: string }
    | undefined;
  const { wallets } = useWallets();
  const { isCorrectNetwork, isSwitching, switchToArc } = useArcNetwork();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const { handle: claimedHandle } = useClaimedHandle();
  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddress = embedded?.address;
  const signedIn = authenticated || Boolean(passwordUser?.id);

  // Profile identity for the avatar and menu header. Same source
  // the profile page reads; failures leave the initials fallback.
  const loadIdentity = useCallback(async () => {
    try {
      const res = await authFetch("/api/social/me", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      setIdentity({
        name: json.name ?? null,
        username: json.username
          ? String(json.username).replace(/^@/, "")
          : null,
        image: json.image ?? null,
        claimedHandle: null,
      });
    } catch {
      // Initials fallback covers it.
    }
  }, []);

  useEffect(() => {
    if (signedIn) void loadIdentity();
  }, [signedIn, loadIdentity]);

  // The profile menu closes on any outside press or Escape, and
  // Escape returns focus to the avatar button.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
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

  if (!signedIn) {
    return (
      <Link href={ROUTES.WELCOME}>
        <Button variant="primary" size="sm" isLoading={!ready}>
          Sign in
        </Button>
      </Link>
    );
  }

  if (authenticated && !embeddedAddress) {
    return (
      <Link href={ROUTES.ADD_FUNDS}>
        <Button variant="primary" size="sm" isLoading={!ready}>
          Create wallet
        </Button>
      </Link>
    );
  }

  if (authenticated && !isCorrectNetwork) {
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

  const fallbackIdentity: Identity = {
    ...(identity ?? {
      name: passwordUser?.name ?? null,
      username: passwordUser?.username ?? null,
      image: null,
      claimedHandle: null,
    }),
    claimedHandle,
  };
  const displayName =
    fallbackIdentity.name ??
    (fallbackIdentity.username
      ? "@" + fallbackIdentity.username.replace(/^@/, "")
      : fallbackIdentity.claimedHandle
        ? "@" + fallbackIdentity.claimedHandle
        : "Your account");
  const secondaryLine =
    fallbackIdentity.claimedHandle &&
    displayName !== "@" + fallbackIdentity.claimedHandle
      ? "VibeID @" + fallbackIdentity.claimedHandle
      : embeddedAddress
        ? truncateAddress(embeddedAddress)
        : null;

  return (
    <div className="relative" ref={menuRef}>
      <button
        ref={buttonRef}
        onClick={() => setMenuOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="Profile menu"
        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full pressable"
      >
        <Avatar identity={fallbackIdentity} size={36} />
      </button>
      {menuOpen ? (
        <div
          role="menu"
          aria-label="Profile"
          className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] animate-pop-in rounded-3xl border border-[var(--line)] bg-white p-2 text-left shadow-[0_16px_40px_color-mix(in_srgb,var(--fg)_14%,transparent)] [transform-origin:top_right]"
        >
          <div className="flex items-center gap-3 px-3 py-3">
            <Avatar identity={fallbackIdentity} size={44} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--fg)]">
                {displayName}
              </p>
              {secondaryLine ? (
                <p className="truncate text-xs text-[var(--fg-muted)]">
                  {secondaryLine}
                </p>
              ) : null}
            </div>
          </div>
          <div className="my-1 border-t border-[var(--line)]" />
          <Link
            role="menuitem"
            href={ROUTES.SOCIAL_PROFILE}
            onClick={() => setMenuOpen(false)}
            className={menuItemClass}
          >
            <span className="text-[var(--fg-muted)]">{icons.profile}</span>
            Profile
          </Link>
          <Link
            role="menuitem"
            href={ROUTES.SOCIAL_PROFILE + "#connected-apps"}
            onClick={() => setMenuOpen(false)}
            className={menuItemClass}
          >
            <span className="text-[var(--fg-muted)]">{icons.apps}</span>
            Connected apps
          </Link>
          <Link
            role="menuitem"
            href={ROUTES.SECURITY}
            onClick={() => setMenuOpen(false)}
            className={menuItemClass}
          >
            <span className="text-[var(--fg-muted)]">{icons.security}</span>
            Account security
          </Link>
          <Link
            role="menuitem"
            href={ROUTES.ADD_FUNDS}
            onClick={() => setMenuOpen(false)}
            className={menuItemClass}
          >
            <span className="text-[var(--fg-muted)]">{icons.funds}</span>
            Add funds
          </Link>
          {embeddedAddress ? (
            <button
              role="menuitem"
              onClick={handleCopyAddress}
              className={menuItemClass}
            >
              <span className="text-[var(--fg-muted)]">{icons.copy}</span>
              {copied ? "Copied" : "Copy wallet address"}
            </button>
          ) : null}
          {!authenticated ? (
            <Link
              role="menuitem"
              href={ROUTES.WELCOME}
              onClick={() => setMenuOpen(false)}
              className={menuItemClass}
            >
              <span className="text-[var(--fg-muted)]">{icons.signIn}</span>
              Sign in with X or Google to sign payments
            </Link>
          ) : null}
          <div className="my-1 border-t border-[var(--line)]" />
          <button
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              if (authenticated) {
                void logout();
              } else {
                void authClient.signOut().then(() => {
                  window.location.href = ROUTES.HOME;
                });
              }
            }}
            className={menuItemClass}
          >
            <span className="text-[var(--fg-muted)]">{icons.signOut}</span>
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
