/**
 * Authenticated fetch for app API routes (VibeWallet Phase C1).
 *
 * App API routes reject unauthenticated calls. The client proves the
 * app session with a Privy token in the Authorization header: the
 * identity token when Privy issues one (dashboard toggle on), else
 * the access token. AccountLinker registers the token getter once
 * Privy is mounted; call sites just use authFetch like fetch.
 *
 * The Better Auth session cookie still rides along on same-origin
 * requests, so legacy account sessions keep working during the
 * transition. The server names which session it trusts per route
 * (src/lib/server/appSession.ts).
 */

type TokenGetter = () => Promise<string | null>;

let tokenGetter: TokenGetter | null = null;

export function registerAppTokenGetter(getter: TokenGetter | null): void {
  tokenGetter = getter;
}

export async function authFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (tokenGetter && !headers.has("Authorization")) {
    try {
      const token = await tokenGetter();
      if (token) headers.set("Authorization", "Bearer " + token);
    } catch {
      // No token available; the request goes out with cookies only
      // and the server answers honestly (401 when signed out).
    }
  }
  return fetch(input, { ...init, headers });
}
