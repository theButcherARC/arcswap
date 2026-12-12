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
 * The wall lands signed-out visitors here. Two doors only: X and
 * Google, matching the Privy loginMethods config. Signing in creates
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

  const start = (method: "twitter" | "google") => {
    setError(null);
    login({ loginMethods: [method] });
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
            <button
              type="button"
              disabled={!ready}
              onClick={() => start("twitter")}
              className="pressable flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-[var(--fg)] px-6 text-[15px] font-bold text-[var(--bg-raised)] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <XGlyph className="h-5 w-5" />
              Continue with X
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => start("google")}
              className="pressable flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--bg-raised)] px-6 text-[15px] font-bold text-[var(--fg)] transition-colors hover:bg-[var(--glass-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GoogleGlyph className="h-5 w-5" />
              Continue with Google
            </button>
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
            With X, your username becomes the name people pay you by.
            With Google, you can connect X later to unlock your VibeID.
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
