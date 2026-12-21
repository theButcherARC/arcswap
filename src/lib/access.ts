/**
 * Access model helpers (VibeWallet Phase C1).
 *
 * One shared place decides what a signed-in account can unlock.
 * Haroon's ruling: X and Google both sign in; a Google-only account
 * is a real account that roams the app, and VibeID-gated surfaces
 * (pay by handle identity, profile and VibeID surfaces, Square
 * posting identity) show a connect-X prompt at the point of use.
 * Every gated surface checks through here, never ad hoc.
 *
 * The input is the Privy user object (structural type, so server
 * code can pass the linked accounts parsed from a verified Privy
 * identity token through the same helpers).
 */

export interface LinkedAccountLike {
  type: string;
  username?: string | null;
  email?: string | null;
  address?: string | null;
  subject?: string | null;
  name?: string | null;
  // Avatar fields. The verified Privy identity token carries the raw
  // snake_case profile_picture_url on twitter_oauth; the client SDK
  // maps it to profilePictureUrl. Google carries no picture in Privy
  // today, but read the same fields so a Google picture, when one is
  // present, works as the fallback without another change.
  profile_picture_url?: string | null;
  profilePictureUrl?: string | null;
  picture?: string | null;
  walletClientType?: string | null;
  connectorType?: string | null;
}

export interface AccessUserLike {
  linkedAccounts?: LinkedAccountLike[] | null;
}

function accounts(user: AccessUserLike | null | undefined): LinkedAccountLike[] {
  return user?.linkedAccounts ?? [];
}

/** The linked X account, when the user has connected X. */
export function xAccountOf(
  user: AccessUserLike | null | undefined,
): LinkedAccountLike | null {
  return accounts(user).find((a) => a.type === "twitter_oauth") ?? null;
}

/** The linked Google account, when the user has connected Google. */
export function googleAccountOf(
  user: AccessUserLike | null | undefined,
): LinkedAccountLike | null {
  return accounts(user).find((a) => a.type === "google_oauth") ?? null;
}

export function hasXLinked(user: AccessUserLike | null | undefined): boolean {
  return xAccountOf(user) !== null;
}

export function hasGoogleLinked(
  user: AccessUserLike | null | undefined,
): boolean {
  return googleAccountOf(user) !== null;
}

/** True when a passkey is linked as a backup login (Phase C4). */
export function hasPasskeyLinked(
  user: AccessUserLike | null | undefined,
): boolean {
  return accounts(user).some((a) => a.type === "passkey");
}

/**
 * The one VibeID gate check. VibeID-gated surfaces call this and
 * render ConnectXPrompt when it returns false. Claimed-handle state
 * joins this check in Phase D; in C1 the gate is the X link itself,
 * because the VibeID claim is seeded from the X username.
 */
export function canUseVibeId(user: AccessUserLike | null | undefined): boolean {
  return hasXLinked(user);
}

export interface VibeIdGate {
  /** True when the surface may render its VibeID identity state. */
  allowed: boolean;
  /** Why not, in one word, for copy and logging. Null when allowed. */
  reason: "signed-out" | "connect-x" | null;
}

/**
 * The one gated-surface helper (Phase C3). Every VibeID-gated
 * surface, profile and claim state, Square posting identity, pay
 * by handle identity, Add funds claim card, asks here instead of
 * re-deriving the rule. A legacy Better Auth session counts as
 * allowed because those accounts arrived through X; pass it as
 * hasLegacySession where the surface still reads one. Claimed
 * handle state joins this check in Phase D.
 */
export function requireVibeId(
  user: AccessUserLike | null | undefined,
  options?: { authenticated?: boolean; hasLegacySession?: boolean },
): VibeIdGate {
  if (options?.hasLegacySession) return { allowed: true, reason: null };
  if (canUseVibeId(user)) return { allowed: true, reason: null };
  if (options?.authenticated === false) {
    return { allowed: false, reason: "signed-out" };
  }
  return { allowed: false, reason: "connect-x" };
}

export function xUsernameOf(
  user: AccessUserLike | null | undefined,
): string | null {
  const username = xAccountOf(user)?.username;
  return username ? username.replace(/^@/, "") : null;
}

function avatarUrlOf(
  account: LinkedAccountLike | null,
): string | null {
  const url =
    account?.profile_picture_url ??
    account?.profilePictureUrl ??
    account?.picture ??
    null;
  const trimmed = url?.trim();
  return trimmed ? trimmed : null;
}

/** Current X profile picture from the linked account, when present. */
export function xAvatarOf(
  user: AccessUserLike | null | undefined,
): string | null {
  return avatarUrlOf(xAccountOf(user));
}

/** Google profile picture from the linked account, when present. */
export function googleAvatarOf(
  user: AccessUserLike | null | undefined,
): string | null {
  return avatarUrlOf(googleAccountOf(user));
}

/**
 * The avatar to store and show: X first, Google as the fallback
 * when X has no picture. Null when neither carries one.
 */
export function linkedAvatarOf(
  user: AccessUserLike | null | undefined,
): string | null {
  return xAvatarOf(user) ?? googleAvatarOf(user);
}

/** The Privy embedded wallet address, when one exists. */
export function embeddedWalletOf(
  user: AccessUserLike | null | undefined,
): string | null {
  const wallet = accounts(user).find(
    (a) => a.type === "wallet" && a.walletClientType === "privy",
  );
  return wallet?.address ?? null;
}
