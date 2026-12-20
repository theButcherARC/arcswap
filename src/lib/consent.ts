/**
 * Consent agreement version (Haroon order, 2026-12-20).
 *
 * One version covers both Terms and Privacy. When either page
 * changes in a way that matters, bump the version and every
 * account is asked to agree again; the old record stays.
 */
export const CONSENT_VERSION = "1.0";
export const CONSENT_EFFECTIVE = "20 December 2026";

export const CONSENT_SUMMARY =
  "VibeFlow is non-custodial: your wallet and keys stay yours, and VibeFlow never holds your funds. Onchain payments are final once sent. You are responsible for your account, your backup login, and your password. BatchPay charges a 0.2 percent fee, shown before you sign.";
