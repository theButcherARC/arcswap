"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLogin, usePrivy } from "@privy-io/react-auth";
import { LogoMark } from "@/components/brand/Logo";
import { ROUTES } from "@/constants/routes";

/**
 * Sign-in screen (VibeWallet Phase C1, route /welcome).
 *
 * The wall lands signed-out visitors here. Three doors: X and
 * Google (Privy loginMethods), and VibeID + password, the backup
 * credential from Phase C2. The password door opens the account;
 * signing payments still needs the X or Google wallet session,
 * and the copy under the form says so. Signing in creates
 * the embedded VibeFlow wallet for users who do not have one yet
 * (createOnLogin), so the copy can promise a wallet with no seed
 * phrase step. MetaMask stays a funding source inside the app, not
 * a login door.
 */

function XGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function GoogleGlyph({ className }: { className?: string }) {
  // Google brand mark, shown as-is like other brand art.
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.1 3.7-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5l-3.9 3C3.3 21.3 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-3.9-3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l3.9-3z"
      />
      <path
        fill="#EA4335"
        d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l3.9 3c.9-2.8 3.6-4.9 6.8-4.9z"
      />
    </svg>
  );
}

function safeNext(raw: string | null): string {
  if (!raw) return ROUTES.HOME_PAGE;
  // Internal paths only: no protocol-relative or absolute URLs.
  if (!raw.startsWith("/") || raw.startsWith("//")) return ROUTES.HOME_PAGE;
  if (raw === ROUTES.WELCOME) return ROUTES.HOME_PAGE;
  return raw;
}

export function WelcomeCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  // Sign up and Sign in share the same two doors; the mode only
  // changes the copy so the screen matches how the visitor arrived.
  const signup = searchParams.get("mode") === "signup";
  const { ready, authenticated } = usePrivy();
  const [error, setError] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<"request" | "code">("request");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetNote, setResetNote] = useState<string | null>(null);
  const [slowReady, setSlowReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setSlowReady(true), 8000);
    return () => clearTimeout(timer);
  }, [ready]);
  const { login } = useLogin({
    onComplete: () => router.replace(next),
    onError: () =>
      setError(
        "That sign-in did not finish. Check the popup was not blocked, then try again.",
      ),
  });

  // Already signed in: the wall sent nobody here, go straight in.
  useEffect(() => {
    if (ready && authenticated) router.replace(next);
  }, [ready, authenticated, next, router]);

  const start = (method: "twitter" | "google" | "passkey") => {
    setError(null);
    login({ loginMethods: [method] });
  };

  const passwordSignIn = async () => {
    setError(null);
    setPasswordBusy(true);
    try {
      const res = await fetch("/api/account/password-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? "Password sign-in unavailable right now");
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("Password sign-in unavailable right now");
    } finally {
      setPasswordBusy(false);
    }
  };

  const requestReset = async () => {
    setError(null);
    setResetNote(null);
    setPasswordBusy(true);
    try {
      const res = await fetch("/api/account/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const data = (await res.json().catch(() => null)) as {
        message?: string;
        emailConfigured?: boolean;
      } | null;
      if (data?.emailConfigured === false) {
        setResetNote(
          "Email codes are not switched on yet, so a reset code cannot be sent right now. Sign in with X or Google instead.",
        );
        return;
      }
      setResetNote(
        data?.message ??
          "If that account has a verified email, a reset code is on its way.",
      );
      setResetStep("code");
    } catch {
      setError("Password reset unavailable right now");
    } finally {
      setPasswordBusy(false);
    }
  };

  const finishReset = async () => {
    setError(null);
    setPasswordBusy(true);
    try {
      const res = await fetch("/api/account/password-reset", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          code: resetCode,
          newPassword: resetPassword,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? "Password reset unavailable right now");
        return;
      }
      setResetOpen(false);
      setResetStep("request");
      setResetCode("");
      setResetPassword("");
      setPassword("");
      setResetNote("Password reset. Sign in with your new password.");
    } catch {
      setError("Password reset unavailable right now");
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-[var(--bg)] px-4 py-6 sm:px-6">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Link
          href={ROUTES.HOME}
          className="flex items-center gap-2.5"
          aria-label="VibeFlow home"
        >
          <LogoMark size={32} />
          <span className="text-lg font-semibold tracking-tight text-[var(--fg)]">
            VibeFlow
          </span>
        </Link>
        <Link
          href={ROUTES.ROADMAP}
          className="flex min-h-[44px] items-center text-sm font-medium text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
        >
          Roadmap
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center py-10">
        <section className="vf-card w-full max-w-md p-6 sm:p-8">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-[var(--fg)]">
            {signup ? "Create your VibeFlow account" : "Welcome to VibeFlow"}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--fg-muted)]">
            {signup
              ? "Sign up to pay and get paid in USDC on Arc. Your VibeFlow wallet is created for you when you sign up, with no seed phrase to write down."
              : "Sign in to pay and get paid in USDC on Arc. Your VibeFlow wallet is created for you when you sign in, with no seed phrase to write down."}
          </p>

          <div className="mt-7 flex flex-col gap-3">
            <div>
              <button
                type="button"
                disabled={!ready}
                onClick={() => start("twitter")}
                className="pressable flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-full bg-[var(--fg)] px-6 text-base font-bold text-[var(--bg-raised)] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <XGlyph className="h-5 w-5" />
                Continue with X
              </button>
              <p className="mt-2 text-center text-sm font-medium text-[var(--fg-muted)]">
                X gives you your VibeID username, the name people pay you by.
              </p>
            </div>
            <button
              type="button"
              disabled={!ready}
              onClick={() => start("google")}
              className="pressable flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--bg-raised)] px-6 text-[15px] font-semibold text-[var(--fg-muted)] transition-colors hover:bg-[var(--glass-strong)] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GoogleGlyph className="h-5 w-5" />
              Continue with Google
            </button>
            {signup ? (
              <p className="text-center text-xs leading-relaxed text-[var(--fg-faint)]">
                Starting with Google? Next step you connect X to get
                your username.
              </p>
            ) : null}
            {signup ? (
              <p className="text-center text-xs leading-relaxed text-[var(--fg-faint)]">
                Creating an account includes agreeing to the{" "}
                <Link href={ROUTES.TERMS} target="_blank" className="font-semibold text-[var(--accent)]">
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link href={ROUTES.PRIVACY} target="_blank" className="font-semibold text-[var(--accent)]">
                  Privacy Policy
                </Link>
                . The agreement step appears right after sign-up.
              </p>
            ) : null}
            <button
              type="button"
              disabled={!ready}
              onClick={() => start("passkey")}
              className="pressable min-h-[44px] w-full text-sm font-semibold text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Sign in with passkey
            </button>
          </div>


          <div className="mt-6 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-[var(--line)]" />
            <span className="text-xs font-semibold text-[var(--fg-faint)]">
              or with your password
            </span>
            <span className="h-px flex-1 bg-[var(--line)]" />
          </div>

          <div className="mt-5 flex flex-col gap-3">
            <div>
              <label htmlFor="welcome-identifier" className="vf-label">
                VibeID or email
              </label>
              <input
                id="welcome-identifier"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                placeholder="yourname or you@email.com"
                className="vf-input w-full px-4 py-3.5"
              />
            </div>
            {!resetOpen ? (
              <>
                <div>
                  <label htmlFor="welcome-password" className="vf-label">
                    Password
                  </label>
                  <input
                    id="welcome-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void passwordSignIn();
                    }}
                    autoComplete="current-password"
                    className="vf-input w-full px-4 py-3.5"
                  />
                </div>
                <button
                  type="button"
                  disabled={passwordBusy || !identifier.trim() || !password}
                  onClick={() => void passwordSignIn()}
                  className="vf-btn-primary pressable disabled:cursor-not-allowed"
                >
                  {passwordBusy ? "Signing in..." : "Sign in with password"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetOpen(true);
                    setError(null);
                    setResetNote(null);
                  }}
                  className="min-h-[44px] text-sm font-semibold text-[var(--accent)]"
                >
                  Forgot your password?
                </button>
              </>
            ) : resetStep === "request" ? (
              <>
                <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
                  We email a 6-digit reset code to the verified email on
                  the account. It expires in 15 minutes.
                </p>
                <button
                  type="button"
                  disabled={passwordBusy || !identifier.trim()}
                  onClick={() => void requestReset()}
                  className="vf-btn-primary pressable disabled:cursor-not-allowed"
                >
                  {passwordBusy ? "Sending..." : "Email me a reset code"}
                </button>
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="min-h-[44px] text-sm font-semibold text-[var(--fg-muted)]"
                >
                  Back to password sign-in
                </button>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="welcome-reset-code" className="vf-label">
                    Reset code
                  </label>
                  <input
                    id="welcome-reset-code"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6-digit code"
                    className="vf-input w-full px-4 py-3.5"
                  />
                </div>
                <div>
                  <label htmlFor="welcome-reset-password" className="vf-label">
                    New password
                  </label>
                  <input
                    id="welcome-reset-password"
                    type="password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    autoComplete="new-password"
                    className="vf-input w-full px-4 py-3.5"
                  />
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-faint)]">
                    Use at least 10 characters.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={
                    passwordBusy ||
                    resetCode.trim().length !== 6 ||
                    resetPassword.length < 10
                  }
                  onClick={() => void finishReset()}
                  className="vf-btn-primary pressable disabled:cursor-not-allowed"
                >
                  {passwordBusy ? "Resetting..." : "Reset password"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetOpen(false);
                    setResetStep("request");
                  }}
                  className="min-h-[44px] text-sm font-semibold text-[var(--fg-muted)]"
                >
                  Back to password sign-in
                </button>
              </>
            )}
            {resetNote ? (
              <p className="rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--fg)]">
                {resetNote}
              </p>
            ) : null}
            <p className="text-sm leading-relaxed text-[var(--fg-faint)]">
              Password sign-in opens your account. To sign payments, sign
              in with X or Google so your VibeFlow wallet can sign.
            </p>
          </div>

          {!ready && slowReady ? (
            <p className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--warn)]">
              Sign-in is taking longer than usual to load. Check your
              connection, then refresh this page.
            </p>
          ) : null}

          {error ? (
            <p className="mt-4 rounded-2xl bg-[var(--danger-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--danger)]">
              {error}
            </p>
          ) : null}

          <p className="mt-6 text-sm leading-relaxed text-[var(--fg-muted)]">
            With Google, you can connect X later. Without X there is no
            VibeID username.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[var(--fg-faint)]">
            Already have USDC in MetaMask? Sign in first, then add funds
            from it inside the app.
          </p>
        </section>
      </div>

      <p className="mx-auto w-full max-w-6xl text-center text-xs text-[var(--fg-faint)]">
        The people layer of Arc. USDC payments, signed by you.
      </p>
    </main>
  );
}
