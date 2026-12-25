"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { authFetch } from "@/lib/appFetch";
import { authClient } from "@/lib/auth-client";
import { CONSENT_SUMMARY } from "@/lib/consent";
import { ROUTES } from "@/constants/routes";

/**
 * Consent agreement step (Haroon order, 2026-12-20).
 *
 * Registration includes signing the consent agreement: a plain
 * summary, links to Terms and Privacy, and one explicit agree
 * action. It appears for X-first and Google-first accounts alike,
 * and for existing accounts with no consent on record, returning
 * each session until agreed, same strength as the password,
 * backup login, and identity prompts. A version change asks
 * again. The record lives server-side: account, version, date.
 */
export function ConsentPrompt() {
  const { ready, authenticated } = usePrivy();
  const { data: passwordSession } = authClient.useSession();
  const signedIn = authenticated || Boolean(passwordSession?.user?.id);
  const [needsConsent, setNeedsConsent] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStorage.getItem("vf-consent-prompt-dismissed") === "1") {
      setDismissed(true);
    }
  }, []);

  useEffect(() => {
    if (!ready || !signedIn) return;
    let cancelled = false;
    authFetch("/api/account/consent", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { needsConsent?: boolean };
        if (!cancelled) setNeedsConsent(Boolean(json.needsConsent));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ready, signedIn]);

  if (!ready || !signedIn || dismissed || needsConsent !== true) return null;

  const dismiss = () => {
    sessionStorage.setItem("vf-consent-prompt-dismissed", "1");
    setDismissed(true);
  };

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/account/consent", { method: "POST" });
      if (!res.ok) throw new Error("failed");
      setNeedsConsent(false);
    } catch {
      setError("Could not record your agreement. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6">
      <section className="vf-card p-5 sm:p-6" aria-label="Consent agreement">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold leading-snug text-[var(--fg)]">
              One agreement before you go further
            </h2>
            <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">
              {CONSENT_SUMMARY}
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss for now"
            onClick={dismiss}
            className="pressable flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--glass-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <p className="mt-3 flex flex-wrap gap-x-5 text-sm">
          <Link
            href={ROUTES.TERMS}
            target="_blank"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]"
          >
            Read the Terms of Service
          </Link>
          <Link
            href={ROUTES.PRIVACY}
            target="_blank"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]"
          >
            Read the Privacy Policy
          </Link>
        </p>

        {error ? (
          <p className="mt-2 text-sm font-medium text-[var(--danger)]">{error}</p>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => void agree()}
          className="vf-btn-primary pressable mt-3 min-h-[54px] w-full disabled:cursor-not-allowed"
        >
          {busy ? "Recording..." : "I agree to the Terms and Privacy Policy"}
        </button>
        <p className="mt-2 text-center text-xs leading-relaxed text-[var(--fg-faint)]">
          Your agreement is recorded with the version and date, and shown in
          Account security.
        </p>
      </section>
    </div>
  );
}
