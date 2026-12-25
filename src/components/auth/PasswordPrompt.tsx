"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import { authFetch } from "@/lib/appFetch";
import { ROUTES } from "@/constants/routes";

/**
 * Mandatory backup password prompt (Phase C2).
 *
 * Every account must set a backup password. The prompt appears
 * after sign-in until it is done; dismissing hides it for this
 * browser session only, so it keeps returning without trapping
 * existing users out of the app. It never shows on the security
 * screen itself, where the password is set.
 */
export function PasswordPrompt() {
  const { ready, authenticated } = usePrivy();
  const pathname = usePathname();
  const [needsPassword, setNeedsPassword] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("vf-password-prompt-dismissed") === "1") {
      setDismissed(true);
    }
  }, []);

  useEffect(() => {
    if (!ready || !authenticated) return;
    let cancelled = false;
    authFetch("/api/account/security")
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { hasPassword?: boolean };
        if (!cancelled) setNeedsPassword(data.hasPassword === false);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ready, authenticated, pathname]);

  if (!needsPassword || dismissed || pathname === ROUTES.SECURITY) {
    return null;
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
      <div className="vf-card flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--warn-soft)] text-[var(--warn)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
            <path d="M12 8v4" />
            <path d="M12 16h.01" />
          </svg>
        </span>
        <p className="flex-1 text-sm leading-relaxed text-[var(--fg-muted)]">
          <span className="font-semibold text-[var(--fg)]">
            Set your backup password.
          </span>{" "}
Set a backup password so you can regain access if you ever lose your Google or X login. Required for every account.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Link href={ROUTES.SECURITY} className="vf-btn-ghost pressable min-h-[44px]">
            Set password
          </Link>
          <button
            type="button"
            aria-label="Dismiss for now"
            onClick={() => {
              sessionStorage.setItem("vf-password-prompt-dismissed", "1");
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
