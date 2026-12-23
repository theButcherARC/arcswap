import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "crypto";

/**
 * TOTP primitives (VibeWallet Phase C3).
 *
 * Pure functions, no database and no Privy: RFC 6238 TOTP with
 * HMAC-SHA1, 30-second steps, 6 digits, plus or minus one step of
 * clock tolerance. The secret is encrypted at rest with
 * AES-256-GCM keyed by the app secret; backup codes are stored
 * only as HMAC digests. Nothing here logs a secret or a code.
 *
 * Route taken: app module, not the Better Auth two-factor plugin.
 * The plugin endpoints require a Better Auth session, and the
 * main login surface is Privy (X and Google), whose users often
 * have no Better Auth session at all. Enrolment and challenges
 * therefore run on the same app-session authorization as the C2
 * password routes, with storage on the create-on-first-use
 * pattern from privy_links and password_login_attempts.
 */

export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const BACKUP_CODE_COUNT = 10;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** 160-bit secret, the RFC 4226 recommended size. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCounter(atMs: number): number {
  return Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
}

export function totpCodeForCounter(secret: string, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counterBuf)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/**
 * Verify a code with plus or minus one step of tolerance.
 * Returns the matched counter so the caller can enforce replay
 * protection (a counter is accepted once), or null on no match.
 */
export function matchTotpCode(
  secret: string,
  code: string,
  atMs: number = Date.now(),
): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const current = totpCounter(atMs);
  for (const counter of [current - 1, current, current + 1]) {
    const expected = Buffer.from(totpCodeForCounter(secret, counter));
    const actual = Buffer.from(clean);
    if (
      expected.length === actual.length &&
      timingSafeEqual(expected, actual)
    ) {
      return counter;
    }
  }
  return null;
}

export function otpauthUri(secret: string, accountName: string): string {
  const label = encodeURIComponent("VibeFlow:" + accountName);
  const params = new URLSearchParams({
    secret,
    issuer: "VibeFlow",
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return "otpauth://totp/" + label + "?" + params.toString();
}

function requireAppSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    // Never derive keys or digests from an empty string: anyone
    // could then decrypt stored TOTP secrets or forge backup
    // code digests. This is a server configuration error.
    throw new Error(
      "BETTER_AUTH_SECRET is not configured; cannot use two-factor secrets",
    );
  }
  return secret;
}

function encryptionKey(): Buffer {
  return createHash("sha256")
    .update("vibeflow-totp:" + requireAppSecret())
    .digest();
}

/** AES-256-GCM, stored as iv.tag.ciphertext in base64url. */
export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptTotpSecret(stored: string): string | null {
  // Resolve the key outside the try so a missing app secret
  // throws as a configuration error instead of looking like a
  // corrupt stored secret.
  const key = encryptionKey();
  try {
    const [iv, tag, ciphertext] = stored
      .split(".")
      .map((part) => Buffer.from(part, "base64url"));
    if (!iv || !tag || !ciphertext) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/** Backup codes: 10 codes, grouped for reading, shown once. */
export function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < BACKUP_CODE_COUNT; i += 1) {
    const raw = base32Encode(randomBytes(5)).slice(0, 8);
    codes.push(raw.slice(0, 4) + "-" + raw.slice(4));
  }
  return codes;
}

export function backupCodeDigest(code: string): string {
  const secret = requireAppSecret();
  const clean = code.toUpperCase().replace(/[^A-Z2-7]/g, "");
  return createHmac("sha256", secret)
    .update("vibeflow-backup-code:" + clean)
    .digest("hex");
}

export function isBackupCodeShape(code: string): boolean {
  return /^[A-Za-z2-7]{4}-?[A-Za-z2-7]{4}$/.test(code.trim());
}
