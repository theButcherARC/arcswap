"use client";

import { useLinkAccount, usePrivy } from "@privy-io/react-auth";
import { googleAccountOf, hasGoogleLinked, hasXLinked } from "@/lib/access";
import { SectionHeader } from "@/components/ui/SectionHeader";

/**
 * Connected apps list (VibeWallet Phase C2): every app connected
 * to the account in one place, shared by Account security and the
 * profile page. Linked state comes from the caller, which reads
 * the same /api/account/security source in both places. Future
 * providers slot in as rows in the apps array; only wired
 * providers ship. Passkey is not a connected app (Haroon,
 * 2026-12-21): it lives in Account security settings. Each row
 * names the linked identity, X handle or Google email.
 */

const appsIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="2" />
    <rect x="14" y="3" width="7" height="7" rx="2" />
    <rect x="3" y="14" width="7" height="7" rx="2" />
    <rect x="14" y="14" width="7" height="7" rx="2" />
  </svg>
);

export interface ConnectedAppsState {
  xLinked: boolean;
  xUsername: string | null;
  googleLinked: boolean;
  googleEmail: string | null;
}

export function ConnectedApps({ state }: { state: ConnectedAppsState }) {
  const { ready: privyReady, authenticated: privyAuthenticated, user: privyUser } =
    usePrivy();
  const { linkGoogle, linkTwitter } = useLinkAccount();

  // Identity shown, not just linked (Haroon, 2026-12-21): the
  // Google row names the account email, like X names the handle.
  // Server state first, Privy linked account as the live fallback.
  const googleEmail =
    state.googleEmail ?? googleAccountOf(privyUser)?.email ?? null;

  const apps = [
    {
      name: "X",
      linked: state.xLinked,
      detail: state.xLinked
        ? "linked" +
          (state.xUsername
            ? " as @" + state.xUsername.replace(/^@/, "")
            : "")
        : "not linked yet",
      actionLabel: "Connect X",
      onConnect: () => linkTwitter(),
    },
    {
      name: "Google",
      linked: state.googleLinked,
      detail: state.googleLinked
        ? "linked" +
          (googleEmail ? " as " + googleEmail : "")
        : "not linked yet",
      actionLabel: "Link Google",
      onConnect: () => linkGoogle(),
    },
  ];

  return (
    <section className="vf-card p-5 sm:p-7">
      <SectionHeader
        icon={appsIcon}
        title="Connected apps"
        subtitle="Every app connected to your account, in one place. Backup login is required: if one account is suspended or locked, the other is how you keep your wallet."
      />
      <div className="mt-5 flex flex-col gap-3">
        {apps.map((app) => (
          <div
            key={app.name}
            className="vf-card-sub flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <p className="text-sm text-[var(--fg-muted)]">
              <span className="font-semibold text-[var(--fg)]">{app.name}</span>{" "}
              {app.detail}
            </p>
            {!app.linked && privyAuthenticated ? (
              <button
                type="button"
                onClick={app.onConnect}
                className="vf-btn-ghost pressable min-h-[44px]"
              >
                {app.actionLabel}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {privyReady && !privyAuthenticated ? (
        <p className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--warn)]">
          You signed in with your password. To link a backup login, sign in
          with X or Google first, then come back here.
        </p>
      ) : null}
      {privyAuthenticated && hasXLinked(privyUser) && hasGoogleLinked(privyUser) ? (
        <p className="mt-4 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--fg)]">
          Both logins are linked. Either one can bring you back to your
          wallet.
        </p>
      ) : null}
    </section>
  );
}
