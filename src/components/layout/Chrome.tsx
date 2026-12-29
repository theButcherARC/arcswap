"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import { Header } from "./Header";
import { AppShell } from "./AppShell";
import { ROUTES } from "@/constants/routes";
import { authClient } from "@/lib/auth-client";

/**
 * Chrome decides the shell per route and holds the access wall
 * (VibeWallet Phase C1).
 *
 * App routes (APP_PREFIXES) require an app session: X or Google
 * sign-in (Privy), or the VibeID + password door (Phase C2, Better
 * Auth session). A password session opens the account; signing a
 * payment still needs the Privy wallet session, and send surfaces
 * say so. A signed-out visitor landing on an app route is sent to
 * /welcome with a next path back. Public surfaces stay public: the
 * landing page, /roadmap, /welcome itself, and public profiles
 * under /u. API routes enforce the same wall server-side; this
 * client redirect is the door, not the lock.
 */
const APP_PREFIXES = [
  "/bulk-pay",
  "/dashboard",
  "/social-profile",
  "/scheduled",
  "/vibrain",
  "/square",
  "/home",
  "/earn",
  "/add-funds",
  "/settings",
  "/get-paid",
  "/agents",
  "/swap",
  "/gigs",
  "/give",
];

function isAppPath(pathname: string): boolean {
  return APP_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  );
}

export function Chrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { ready, authenticated: privyAuthenticated } = usePrivy();
  const { data: passwordSession, isPending: passwordPending } =
    authClient.useSession();
  const isApp = isAppPath(pathname);
  const authenticated =
    privyAuthenticated || Boolean(passwordSession?.user?.id);

  // If Privy is slow to initialise (poor network), do not hold the
  // visitor on a skeleton forever: after the timeout a still
  // unauthenticated visitor is treated as signed out and sent to
  // the sign-in screen, where the doors explain themselves.
  const [readyTimedOut, setReadyTimedOut] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReadyTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [ready]);

  const signedOut =
    isApp &&
    !authenticated &&
    !passwordPending &&
    (ready || readyTimedOut);

  useEffect(() => {
    if (signedOut) {
      router.replace(
        ROUTES.WELCOME + "?next=" + encodeURIComponent(pathname),
      );
    }
  }, [signedOut, pathname, router]);

  if (isApp) {
    if (!authenticated) {
      // Wall holding state: shell chrome with a quiet placeholder,
      // never the app content itself.
      return (
        <AppShell>
          <main className="px-4 pb-16 pt-10 sm:px-6" aria-busy="true">
            <div className="mx-auto w-full max-w-3xl">
              <div className="vf-card p-6">
                <div className="h-5 w-44 animate-pulse rounded bg-[var(--glass-strong)]" />
                <div className="mt-4 h-4 w-64 max-w-full animate-pulse rounded bg-[var(--glass-strong)]" />
                <p className="mt-5 text-sm text-[var(--fg-muted)]">
                  Checking your sign-in...
                </p>
              </div>
            </div>
          </main>
        </AppShell>
      );
    }
    return <AppShell>{children}</AppShell>;
  }

  if (pathname === ROUTES.WELCOME) {
    // The sign-in screen carries its own minimal top row.
    return <>{children}</>;
  }

  return (
    <>
      <Header />
      {children}
    </>
  );
}
