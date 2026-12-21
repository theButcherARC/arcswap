"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { authFetch } from "@/lib/appFetch";
import { ConnectedApps } from "@/components/auth/ConnectedApps";
import { WalletRecovery } from "@/components/auth/WalletRecovery";
import { TwoFactorSettings } from "@/components/auth/TwoFactorSettings";
import { VibeIdMoveCard } from "@/components/auth/VibeIdClaim";
import Link from "next/link";
import { ROUTES } from "@/constants/routes";

/**
 * Account security settings (VibeWallet Phase C2).
 *
 * The backup password is mandatory: until it is set, this screen
 * and the returning prompt after sign-in both say so plainly.
 * Email is collected here and proven with a code; it is the reset
 * path. Nothing on this screen touches wallet keys, and the copy
 * says so where the password is set.
 */

interface SecurityState {
  hasPassword: boolean;
  username: string | null;
  claimedHandle: string | null;
  email: string | null;
  emailVerified: boolean;
  emailConfigured: boolean;
  sessionSource: "privy" | "better-auth";
  xLinked: boolean;
  xUsername: string | null;
  googleLinked: boolean;
  googleEmail: string | null;
  twoFactor: { enabled: boolean; backupCodesRemaining: number };
  consent: {
    currentVersion: string;
    agreedVersion: string | null;
    agreedAt: string | null;
    needsConsent: boolean;
  } | null;
}

const shieldIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

const mailIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </svg>
);

const deviceIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <path d="M11 18h2" />
  </svg>
);

function Note({ tone, children }: { tone: "error" | "ok" | "warn"; children: string }) {
  const classes =
    tone === "error"
      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
      : tone === "warn"
        ? "bg-[var(--warn-soft)] text-[var(--warn)]"
        : "bg-[var(--accent-soft)] text-[var(--fg)]";
  return (
    <p className={"mt-4 rounded-2xl px-4 py-3 text-sm leading-relaxed " + classes}>
      {children}
    </p>
  );
}

export function SecuritySettings() {
  const [state, setState] = useState<SecurityState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordNote, setPasswordNote] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [emailNote, setEmailNote] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [sessionsNote, setSessionsNote] = useState<string | null>(null);
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const [passwordTotpCode, setPasswordTotpCode] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/account/security");
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as SecurityState;
      setState(data);
      if (data.email) setEmail(data.email);
      setLoadError(null);
    } catch {
      setLoadError(
        "Your security settings could not be loaded. Check your connection, then refresh.",
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitPassword = async () => {
    setPasswordError(null);
    setPasswordNote(null);
    if (newPassword.length < 10) {
      setPasswordError("Use at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The two passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await authFetch("/api/account/password", {
        method: state?.hasPassword ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, totpCode: passwordTotpCode }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setPasswordError(data?.error ?? "Could not save the password right now.");
        return;
      }
      setCurrentPassword("");
      setPasswordTotpCode("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNote(
        state?.hasPassword
          ? "Password changed. Other password sessions were signed out."
          : "Backup password set. You can now sign in with your VibeID or email and this password.",
      );
      await load();
    } catch {
      setPasswordError("Could not save the password right now.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const sendEmailCode = async () => {
    setEmailError(null);
    setEmailNote(null);
    setEmailBusy(true);
    try {
      const res = await authFetch("/api/account/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setEmailError(data?.error ?? "The code could not be sent right now.");
        return;
      }
      setCodeSent(true);
      setEmailNote("Code sent. It expires in 15 minutes.");
    } catch {
      setEmailError("The code could not be sent right now.");
    } finally {
      setEmailBusy(false);
    }
  };

  const verifyEmailCode = async () => {
    setEmailError(null);
    setEmailNote(null);
    setEmailBusy(true);
    try {
      const res = await authFetch("/api/account/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: emailCode }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setEmailError(data?.error ?? "That code could not be checked right now.");
        return;
      }
      setEmailCode("");
      setCodeSent(false);
      setEmailNote("Email verified. Password reset codes will go to this address.");
      await load();
    } catch {
      setEmailError("That code could not be checked right now.");
    } finally {
      setEmailBusy(false);
    }
  };

  const revokeSessions = async () => {
    setSessionsNote(null);
    setSessionsBusy(true);
    try {
      const res = await authFetch("/api/account/sessions", {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("revoke failed");
      setSessionsNote(
        "All password sessions are signed out, including this one if you signed in with your password. Your X or Google wallet session is separate and unchanged.",
      );
    } catch {
      setSessionsNote("Could not sign out other devices right now.");
    } finally {
      setSessionsBusy(false);
    }
  };

  const identifier = state?.claimedHandle ?? null;

  return (
    <main className="min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <PageHeader
          title="Account security"
          subtitle="Your backup password and verified email, so your account stays yours even if X or Google is out of reach."
          badge="Security"
          badgeIcon={shieldIcon}
        />

        {loadError ? <Note tone="error">{loadError}</Note> : null}
        {!state && !loadError ? (
          <div className="vf-card p-6" aria-busy="true">
            <div className="h-5 w-44 animate-pulse rounded bg-[var(--glass-strong)]" />
            <p className="mt-4 text-sm text-[var(--fg-muted)]">
              Loading your security settings...
            </p>
          </div>
        ) : null}

        {state ? (
          <div className="flex flex-col gap-5">
            <section className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={shieldIcon}
                title={state.hasPassword ? "Backup password" : "Set your backup password"}
                subtitle={
                  state.hasPassword
                    ? "Sign in with your VibeID or email and this password, any time."
                    : "Required for every account. If X or Google is ever out of reach, this password is how you get back in."
                }
              />
              {identifier ? (
                <p className="mt-4 text-sm text-[var(--fg-muted)]">
                  Your sign-in name:{" "}
                  <span className="font-semibold text-[var(--fg)]">
                    @{identifier}
                  </span>
                </p>
              ) : null}
              <div className="mt-5 flex flex-col gap-4">
                {state.hasPassword ? (
                  <div>
                    <label htmlFor="security-current" className="vf-label">
                      Current password
                    </label>
                    <input
                      id="security-current"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      className="vf-input w-full px-4 py-3.5"
                    />
                  </div>
                ) : null}
                <div>
                  <label htmlFor="security-new" className="vf-label">
                    {state.hasPassword ? "New password" : "Password"}
                  </label>
                  <input
                    id="security-new"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="vf-input w-full px-4 py-3.5"
                  />
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
                    Use at least 10 characters. This password opens your
                    VibeFlow account only; it never touches your wallet keys.
                  </p>
                </div>
                <div>
                  <label htmlFor="security-confirm" className="vf-label">
                    Confirm password
                  </label>
                  <input
                    id="security-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className="vf-input w-full px-4 py-3.5"
                  />
                </div>
                {state.hasPassword && state.twoFactor.enabled ? (
                  <div>
                    <label htmlFor="security-totp" className="vf-label">
                      Authenticator code
                    </label>
                    <input
                      id="security-totp"
                      value={passwordTotpCode}
                      onChange={(e) => setPasswordTotpCode(e.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="6-digit code"
                      className="vf-input w-full px-4 py-3.5"
                    />
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
                      Two-factor is on, so changing your password needs
                      the code from your authenticator app.
                    </p>
                  </div>
                ) : null}
                <button
                  type="button"
                  disabled={
                    passwordBusy ||
                    !newPassword ||
                    !confirmPassword ||
                    (state.hasPassword && !currentPassword) ||
                    (state.hasPassword &&
                      state.twoFactor.enabled &&
                      !passwordTotpCode.trim())
                  }
                  onClick={() => void submitPassword()}
                  className="vf-btn-primary pressable disabled:cursor-not-allowed"
                >
                  {passwordBusy
                    ? "Saving..."
                    : state.hasPassword
                      ? "Change password"
                      : "Set backup password"}
                </button>
              </div>
              {passwordError ? <Note tone="error">{passwordError}</Note> : null}
              {passwordNote ? <Note tone="ok">{passwordNote}</Note> : null}
            </section>


            <ConnectedApps state={state} />

            <TwoFactorSettings
              enabled={state.twoFactor.enabled}
              backupCodesRemaining={state.twoFactor.backupCodesRemaining}
              onChanged={load}
            />

            <WalletRecovery
              hasPassword={state.hasPassword}
              twoFactorEnabled={state.twoFactor.enabled}
            />


            <section className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={shieldIcon}
                title="Consent agreement"
                subtitle="The Terms and Privacy Policy version you agreed to."
              />
              <p className="mt-4 text-sm leading-relaxed text-[var(--fg-muted)]">
                {state.consent && !state.consent.needsConsent && state.consent.agreedAt ? (
                  <>
                    Agreed to version{" "}
                    <span className="font-semibold text-[var(--fg)]">
                      {state.consent.agreedVersion}
                    </span>{" "}
                    on{" "}
                    {new Date(state.consent.agreedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                    .
                  </>
                ) : (
                  "Not agreed yet. The agreement step appears at the top of the app until you agree."
                )}
              </p>
              <p className="mt-2 flex flex-wrap gap-x-5 text-sm">
                <Link href={ROUTES.TERMS} target="_blank" className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]">
                  Terms of Service
                </Link>
                <Link href={ROUTES.PRIVACY} target="_blank" className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]">
                  Privacy Policy
                </Link>
              </p>
            </section>

            <VibeIdMoveCard />

            <section className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={mailIcon}
                title="Verified email"
                subtitle="Password reset codes go to this address, and nowhere else."
              />
              <p className="mt-4 text-sm text-[var(--fg-muted)]">
                {state.emailVerified && state.email ? (
                  <>
                    Verified:{" "}
                    <span className="font-semibold text-[var(--fg)]">
                      {state.email}
                    </span>
                  </>
                ) : (
                  "No verified email yet. Add one so a forgotten password can be reset by email code."
                )}
              </p>
              {!state.emailConfigured ? (
                <Note tone="warn">
                  {state.emailVerified && state.email
                    ? "Email codes are not switched on yet, so a reset code cannot be sent right now. Your password still works; reset by email code starts once email sending is configured."
                    : "Email codes are not switched on yet, so an email cannot be verified right now. Your password still works; reset by email code starts once email sending is configured."}
                </Note>
              ) : null}
              <div className="mt-5 flex flex-col gap-4">
                <div>
                  <label htmlFor="security-email" className="vf-label">
                    Email address
                  </label>
                  <input
                    id="security-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="you@email.com"
                    className="vf-input w-full px-4 py-3.5"
                  />
                </div>
                {codeSent ? (
                  <div>
                    <label htmlFor="security-email-code" className="vf-label">
                      Verification code
                    </label>
                    <input
                      id="security-email-code"
                      value={emailCode}
                      onChange={(e) => setEmailCode(e.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="6-digit code"
                      className="vf-input w-full px-4 py-3.5"
                    />
                  </div>
                ) : null}
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    disabled={emailBusy || !email.trim() || !state.emailConfigured}
                    onClick={() => void sendEmailCode()}
                    className="vf-btn-ghost pressable min-h-[48px] flex-1 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {emailBusy
                      ? "Working..."
                      : codeSent
                        ? "Send a new code"
                        : "Email me a code"}
                  </button>
                  {codeSent ? (
                    <button
                      type="button"
                      disabled={emailBusy || emailCode.trim().length !== 6}
                      onClick={() => void verifyEmailCode()}
                      className="vf-btn-primary pressable flex-1 disabled:cursor-not-allowed"
                    >
                      Verify email
                    </button>
                  ) : null}
                </div>
              </div>
              {emailError ? <Note tone="error">{emailError}</Note> : null}
              {emailNote ? <Note tone="ok">{emailNote}</Note> : null}
            </section>

            <section className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={deviceIcon}
                title="Password sessions"
                subtitle="Sign out every device that entered with your password."
              />
              <button
                type="button"
                disabled={sessionsBusy}
                onClick={() => void revokeSessions()}
                className="vf-btn-ghost pressable mt-5 min-h-[48px] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sessionsBusy
                  ? "Signing out..."
                  : "Sign out all password sessions"}
              </button>
              {sessionsNote ? <Note tone="ok">{sessionsNote}</Note> : null}
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
