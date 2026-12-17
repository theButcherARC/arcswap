"use client";

import { usePrivy } from "@privy-io/react-auth";
import { authClient } from "@/lib/auth-client";

/**
 * True when the visitor entered with the VibeID + password door
 * and has no Privy wallet session (Phase C2). Send surfaces use
 * this to say plainly that signing payments needs X or Google
 * sign-in; the password session alone never signs.
 */
export function usePasswordOnlySession(): boolean {
  const { ready, authenticated } = usePrivy();
  const { data } = authClient.useSession();
  return ready && !authenticated && Boolean(data?.user?.id);
}
