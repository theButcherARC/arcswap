import { randomUUID, timingSafeEqual } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { twoFactor } from "@/lib/db/schema";
import {
  challengeLockedOut,
  recordChallengeFailure,
} from "./passwordAccount";
import {
  backupCodeDigest,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  isBackupCodeShape,
  matchTotpCode,
  otpauthUri,
} from "./totp";

/**
 * TOTP two-factor account layer (VibeWallet Phase C3).
 *
 * Optional, never mandatory enrolment (Haroon's locked ruling).
 * Once enabled, tier 1 actions require a code: changing the
 * backup password, key export initiation, disabling 2FA itself,
 * and regenerating backup codes. Codes are single-use (replay
 * protection by counter), backup codes are single-use each, and
 * failures share the sign-in limits: 5 per account per
 * 15 minutes, 20 per IP.
 *
 * Isolation rule, same as C2: nothing here imports Privy or
 * touches wallet keys. 2FA protects the app account's sensitive
 * actions; signing always needs the wallet layer.
 */

const TOTP_FAIL_KIND = "totp-failed";

let tableReady: Promise<void> | null = null;
function ensureTwoFactorTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS two_factor (
          id text PRIMARY KEY,
          "userId" text NOT NULL UNIQUE,
          "secretEncrypted" text NOT NULL,
          enabled boolean NOT NULL DEFAULT false,
          "backupCodes" text NOT NULL DEFAULT '[]',
          "lastUsedCounter" text,
          "createdAt" timestamp NOT NULL DEFAULT now(),
          "updatedAt" timestamp NOT NULL DEFAULT now()
        )`,
      )
      .then(() => undefined)
      .catch((e) => {
        tableReady = null;
        throw e;
      });
  }
  return tableReady;
}

interface TwoFactorRow {
  id: string;
  userId: string;
  secretEncrypted: string;
  enabled: boolean;
  backupCodes: string;
  lastUsedCounter: string | null;
}

async function rowFor(userId: string): Promise<TwoFactorRow | null> {
  await ensureTwoFactorTable();
  const [row] = await db
    .select()
    .from(twoFactor)
    .where(eq(twoFactor.userId, userId))
    .limit(1);
  return row ?? null;
}

function parseBackupDigests(row: TwoFactorRow): string[] {
  try {
    const parsed = JSON.parse(row.backupCodes) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((d): d is string => typeof d === "string")
      : [];
  } catch {
    return [];
  }
}

export interface TwoFactorState {
  enabled: boolean;
  backupCodesRemaining: number;
}

export async function twoFactorState(
  userId: string,
): Promise<TwoFactorState> {
  // Fail closed: a storage error throws instead of reporting
  // two-factor off, which would let requireTotp pass tier 1
  // actions with no code. Every caller already handles a throw
  // gracefully: the security route wraps this in try/catch and
  // answers 502, and requireTotp callers (password PATCH and
  // verify-password) do the same, so nothing crashes and no
  // gated action goes through on a storage outage.
  const row = await rowFor(userId);
  if (!row || !row.enabled) {
    return { enabled: false, backupCodesRemaining: 0 };
  }
  return {
    enabled: true,
    backupCodesRemaining: parseBackupDigests(row).length,
  };
}

export async function isTwoFactorEnabled(userId: string): Promise<boolean> {
  return (await twoFactorState(userId)).enabled;
}

/**
 * Start enrolment: a fresh secret replaces any pending one. The
 * secret and otpauth URI return to the signed-in user once, for
 * the QR code and manual entry; only the encrypted form is
 * stored. 2FA stays off until the first code verifies.
 */
export async function startEnrolment(
  userId: string,
  accountName: string,
): Promise<{ secret: string; otpauthUri: string } | "already-enabled"> {
  const existing = await rowFor(userId);
  if (existing?.enabled) return "already-enabled";
  const secret = generateTotpSecret();
  const values = {
    secretEncrypted: encryptTotpSecret(secret),
    enabled: false,
    backupCodes: "[]",
    lastUsedCounter: null,
    updatedAt: new Date(),
  };
  if (existing) {
    await db
      .update(twoFactor)
      .set(values)
      .where(eq(twoFactor.id, existing.id));
  } else {
    await db.insert(twoFactor).values({
      id: randomUUID(),
      userId,
      createdAt: new Date(),
      ...values,
    });
  }
  return { secret, otpauthUri: otpauthUri(secret, accountName) };
}

export type ChallengeResult =
  | { ok: true }
  | { ok: false; error: string; status: number };

const LOCKED_ERROR =
  "Too many wrong codes. Wait 15 minutes, then try again.";
const WRONG_ERROR = "That code does not match. Check your authenticator app and try again.";

/**
 * Verify a TOTP or backup code against an enabled enrolment.
 * Consumes the code: a TOTP counter is accepted once ever, a
 * backup code is removed on use. Failures count toward the
 * shared lockout. Callers that only need the tier 1 gate use
 * requireTotp below, which passes when 2FA is off.
 */
export async function verifyTwoFactorCode(
  userId: string,
  code: string,
  ip: string | null,
): Promise<ChallengeResult> {
  const row = await rowFor(userId);
  if (!row || !row.enabled) {
    return { ok: false, error: "Two-factor is not turned on.", status: 409 };
  }
  if (await challengeLockedOut(TOTP_FAIL_KIND, userId, ip)) {
    return { ok: false, error: LOCKED_ERROR, status: 429 };
  }
  const clean = code.trim();

  if (isBackupCodeShape(clean) && !/^\d{6}$/.test(clean)) {
    const digests = parseBackupDigests(row);
    const actual = Buffer.from(backupCodeDigest(clean), "hex");
    const index = digests.findIndex((digest) => {
      const expected = Buffer.from(digest, "hex");
      return (
        expected.length === actual.length &&
        timingSafeEqual(expected, actual)
      );
    });
    if (index >= 0) {
      digests.splice(index, 1);
      await db
        .update(twoFactor)
        .set({ backupCodes: JSON.stringify(digests), updatedAt: new Date() })
        .where(eq(twoFactor.id, row.id));
      return { ok: true };
    }
    await recordChallengeFailure(TOTP_FAIL_KIND, userId, ip);
    return { ok: false, error: WRONG_ERROR, status: 401 };
  }

  const secret = decryptTotpSecret(row.secretEncrypted);
  const counter = secret ? matchTotpCode(secret, clean) : null;
  const lastUsed = row.lastUsedCounter ? Number(row.lastUsedCounter) : -1;
  if (counter === null || counter <= lastUsed) {
    await recordChallengeFailure(TOTP_FAIL_KIND, userId, ip);
    return { ok: false, error: WRONG_ERROR, status: 401 };
  }
  await db
    .update(twoFactor)
    .set({ lastUsedCounter: String(counter), updatedAt: new Date() })
    .where(eq(twoFactor.id, row.id));
  return { ok: true };
}

/**
 * Tier 1 gate: passes when 2FA is off (optional enrolment), and
 * requires a fresh code when it is on. Missing code is a plain
 * 400 naming what to enter, never a silent pass.
 */
export async function requireTotp(
  userId: string,
  code: unknown,
  ip: string | null,
): Promise<ChallengeResult> {
  if (!(await isTwoFactorEnabled(userId))) return { ok: true };
  if (typeof code !== "string" || !code.trim()) {
    return {
      ok: false,
      error: "Enter the 6-digit code from your authenticator app.",
      status: 400,
    };
  }
  return verifyTwoFactorCode(userId, code, ip);
}

/**
 * Finish enrolment: the first code proves the authenticator app
 * holds the secret. Backup codes are issued here, returned once,
 * stored only as digests.
 */
export async function enableTwoFactor(
  userId: string,
  code: string,
  ip: string | null,
): Promise<{ ok: true; backupCodes: string[] } | Extract<ChallengeResult, { ok: false }>> {
  const row = await rowFor(userId);
  if (!row) {
    return { ok: false, error: "Start setup first, then enter the code.", status: 409 };
  }
  if (row.enabled) {
    return { ok: false, error: "Two-factor is already turned on.", status: 409 };
  }
  if (await challengeLockedOut(TOTP_FAIL_KIND, userId, ip)) {
    return { ok: false, error: LOCKED_ERROR, status: 429 };
  }
  const secret = decryptTotpSecret(row.secretEncrypted);
  const counter = secret ? matchTotpCode(secret, code.trim()) : null;
  if (counter === null) {
    await recordChallengeFailure(TOTP_FAIL_KIND, userId, ip);
    return { ok: false, error: WRONG_ERROR, status: 401 };
  }
  const backupCodes = generateBackupCodes();
  await db
    .update(twoFactor)
    .set({
      enabled: true,
      backupCodes: JSON.stringify(backupCodes.map(backupCodeDigest)),
      lastUsedCounter: String(counter),
      updatedAt: new Date(),
    })
    .where(eq(twoFactor.id, row.id));
  return { ok: true, backupCodes };
}

export async function regenerateBackupCodes(
  userId: string,
  code: string,
  ip: string | null,
): Promise<{ ok: true; backupCodes: string[] } | Extract<ChallengeResult, { ok: false }>> {
  const check = await verifyTwoFactorCode(userId, code, ip);
  if (!check.ok) return check;
  const backupCodes = generateBackupCodes();
  await db
    .update(twoFactor)
    .set({
      backupCodes: JSON.stringify(backupCodes.map(backupCodeDigest)),
      updatedAt: new Date(),
    })
    .where(eq(twoFactor.userId, userId));
  return { ok: true, backupCodes };
}

/** Disable after password plus code checks in the route. */
export async function disableTwoFactor(userId: string): Promise<void> {
  await ensureTwoFactorTable();
  await db.delete(twoFactor).where(eq(twoFactor.userId, userId));
}
