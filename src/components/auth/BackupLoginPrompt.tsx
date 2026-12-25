"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLinkAccount, usePrivy } from "@privy-io/react-auth";
import { hasGoogleLinked, hasXLinked } from "@/lib/access";
import { ROUTES } from "@/constants/routes";

/**
 * Mandatory backup login prompt (Haroon, 2026-12-17).
 *
 * Backup login is mandatory, not optional: Privy itself warns that
 * a suspended social account can lose wallet access and recommends
 * linked backup logins. A signed-in user with only one social
 * login is prompted to link the second one, X arrivals link
 * Google, Google arrivals link X. Same strength as the mandatory
 * password prompt: dismissible for this browser session, returns
 * until done, never traps the user out of the app.
 *
 * Linking runs inside the active authenticated Privy session
 * (linkGoogle / linkTwitter), so the second login is proven by
 * its own OAuth flow. Accounts are never linked by matching email
 * alone; AccountLinker refreshes the server record from the
 * verified identity token after linking.
 */
export function BackupLoginPrompt() {
  const { ready, authenticated, user } = usePrivy();
  const { linkGoogle, linkTwitter } = useLinkAccount();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("vf-backup-login-dismissed") === "1") {
      setDismissed(true);
    }
  }, []);

  if (!ready || !authenticated || dismissed || pathname === ROUTES.SECURITY) {
    return null;
  }
  const xLinked = hasXLinked(user);
  const googleLinked = hasGoogleLinked(user);
  if (xLinked === googleLinked) return null;

  const missingGoogle = xLinked && !googleLinked;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
      <div className="vf-card flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--warn-soft)] text-[var(--warn)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </svg>
        </span>
        <p className="flex-1 text-sm leading-relaxed text-[var(--fg-muted)]">
          <span className="font-semibold text-[var(--fg)]">
            Link your backup login.
          </span>{" "}
          {missingGoogle
            ? "Link Google as a backup login so you never lose access to your wallet if your X account is suspended. Required for every account."
            : "Link X as a backup login so you never lose access to your wallet if your Google account is locked. Required for every account."}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => (missingGoogle ? linkGoogle() : linkTwitter())}
            className="vf-btn-ghost pressable min-h-[44px]"
          >
            {missingGoogle ? "Link Google" : "Connect X"}
          </button>
          <button
            type="button"
            aria-label="Dismiss for now"
            onClick={() => {
              sessionStorage.setItem("vf-backup-login-dismissed", "1");
              setDismissed(true);
            }}
            className="pressable flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--line)] bg-[var(--glass-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
