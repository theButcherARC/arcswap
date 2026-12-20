"use client";

import { useState } from "react";
import { useLinkAccount, usePrivy } from "@privy-io/react-auth";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { authFetch } from "@/lib/appFetch";
import { hasPasskeyLinked } from "@/lib/access";

/**
 * Wallet recovery armour (VibeWallet Phase C4, pulled up right
 * after C2 by Haroon's ruling 2026-12-17): passkey enrolment,
 * key export, and the plain-language recovery explanation.
 *
 * Passkey is a backup login, prompted here in settings, never a
 * hard trap. Key export opens Privy's own modal, where the key
 * is shown inside Privy's iframe on a separate domain; our code
 * never displays, logs, or stores key material. Export
 * initiation is gated behind backup password confirmation,
 * verified server-side, plus a TOTP code once two-factor is on
 * (Phase C3 tier 1). A password-only
 * session has no wallet session and cannot export.
 */

const keyIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l9-9" />
    <path d="M17 4l3 3" />
    <path d="M14 7l2 2" />
  </svg>
);

const fingerprintIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 11a3 3 0 0 1 3 3c0 2-.5 4-1 6" />
    <path d="M9 14c0 3-.5 5-1.5 7" />
    <path d="M5.5 10.5A8 8 0 0 1 20 12c0 3-.3 6-1 8" />
    <path d="M4 12a8 8 0 0 1 2-5.5" />
    <path d="M12 8a6 6 0 0 1 6 6c0 2.5-.2 4.5-.6 6.5" />
  </svg>
);

const lifebuoyIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" />
    <path d="M5.6 5.6l3 3M15.4 15.4l3 3M18.4 5.6l-3 3M8.6 15.4l-3 3" />
  </svg>
);

export function WalletRecovery({
  hasPassword,
  twoFactorEnabled,
}: {
  hasPassword: boolean;
  twoFactorEnabled: boolean;
}) {
  const {
    ready: privyReady,
    authenticated: privyAuthenticated,
    user: privyUser,
    exportWallet,
  } = usePrivy();
  const { linkPasskey } = useLinkAccount();
  const [exportPassword, setExportPassword] = useState("");
  const [exportTotpCode, setExportTotpCode] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  const passkeyAdded = hasPasskeyLinked(privyUser);
  const walletSession = privyReady && privyAuthenticated;

  const startExport = async () => {
    setExportError(null);
    setExportBusy(true);
    try {
      const res = await authFetch("/api/account/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: exportPassword, totpCode: exportTotpCode }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setExportError(
          data?.error ?? "Could not check the password right now.",
        );
        return;
      }
      setExportPassword("");
      setExportTotpCode("");
      await exportWallet();
    } catch {
      setExportError(
        "Key export could not be opened right now. Check your connection, then try again.",
      );
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <>
      <section className="vf-card p-5 sm:p-7">
        <SectionHeader
          icon={fingerprintIcon}
          title="Passkey"
          subtitle="Another way back into your wallet if a social account is lost. Your fingerprint, face, or device PIN, no password to remember."
        />
        <p className="mt-4 text-sm text-[var(--fg-muted)]">
          {walletSession ? (
            passkeyAdded ? (
              <>
                <span className="font-semibold text-[var(--fg)]">
                  Passkey added.
                </span>{" "}
                You can use it to come back to your wallet.
              </>
            ) : (
              "No passkey yet. Add one now so a suspended or locked social account can never lock you out of your wallet."
            )
          ) : (
            "You signed in with your password. To add a passkey, sign in with X or Google first, then come back here."
          )}
        </p>
        {walletSession && !passkeyAdded ? (
          <button
            type="button"
            onClick={() => linkPasskey()}
            className="vf-btn-primary pressable mt-5 min-h-[48px]"
          >
            Add passkey
          </button>
        ) : null}
      </section>

      <section className="vf-card p-5 sm:p-7">
        <SectionHeader
          icon={keyIcon}
          title="Export wallet key"
          subtitle="Move the same wallet address into MetaMask and keep the same VibeID. The key is shown by our wallet provider in its own secure window; VibeFlow never sees it."
        />
        <p className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--warn)]">
          Anyone with this key controls the wallet and everything in it.
          Never share it, never type it into a website someone sent you,
          and keep it somewhere only you can reach.
        </p>
        {!walletSession ? (
          <p className="mt-4 text-sm text-[var(--fg-muted)]">
            You signed in with your password, which opens your account
            only. To export your wallet key, sign in with X or Google
            first, then come back here.
          </p>
        ) : !hasPassword ? (
          <p className="mt-4 text-sm text-[var(--fg-muted)]">
            Set your backup password above first. Key export asks for it,
            so a borrowed unlocked phone cannot take your wallet.
          </p>
        ) : (
          <div className="mt-5 flex flex-col gap-4">
            <div>
              <label htmlFor="export-password" className="vf-label">
                Confirm your backup password
              </label>
              <input
                id="export-password"
                type="password"
                value={exportPassword}
                onChange={(e) => setExportPassword(e.target.value)}
                autoComplete="current-password"
                className="vf-input w-full px-4 py-3.5"
              />
            </div>
            {twoFactorEnabled ? (
              <div>
                <label htmlFor="export-totp" className="vf-label">
                  Authenticator code
                </label>
                <input
                  id="export-totp"
                  value={exportTotpCode}
                  onChange={(e) => setExportTotpCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code"
                  className="vf-input w-full px-4 py-3.5"
                />
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
                  Two-factor is on, so key export also needs the code
                  from your authenticator app.
                </p>
              </div>
            ) : null}
            <button
              type="button"
              disabled={
                exportBusy ||
                !exportPassword ||
                (twoFactorEnabled && !exportTotpCode.trim())
              }
              onClick={() => void startExport()}
              className="vf-btn-ghost pressable min-h-[48px] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportBusy ? "Checking..." : "Export wallet key"}
            </button>
            {exportError ? (
              <p className="rounded-2xl bg-[var(--danger-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--danger)]">
                {exportError}
              </p>
            ) : null}
          </div>
        )}
      </section>

      <section className="vf-card p-5 sm:p-7">
        <SectionHeader
          icon={lifebuoyIcon}
          title="How recovery works"
          subtitle="What protects what, in plain words."
        />
        <ul className="mt-4 flex flex-col gap-3 text-sm leading-relaxed text-[var(--fg-muted)]">
          <li>
            <span className="font-semibold text-[var(--fg)]">
              Your backup password
            </span>{" "}
            protects your VibeFlow account. It opens the app, and it
            never touches your wallet keys.
          </li>
          <li>
            <span className="font-semibold text-[var(--fg)]">
              Your wallet
            </span>{" "}
            is protected by your wallet login, your backup login, and
            your passkey. Any one of them brings the wallet back.
          </li>
          <li>
            <span className="font-semibold text-[var(--fg)]">
              If X is suspended,
            </span>{" "}
            sign in with your backup login or your passkey. Same wallet,
            same VibeID, same funds.
          </li>
          <li>
            <span className="font-semibold text-[var(--fg)]">
              Your exported key
            </span>{" "}
            is full control of the wallet, in any wallet app. Guard it
            like cash.
          </li>
        </ul>
      </section>
    </>
  );
}
