import { createHmac, randomInt, randomUUID, timingSafeEqual } from "crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  account,
  passwordLoginAttempts,
  session,
  user as userTable,
  verification,
} from "@/lib/db/schema";
import { hashPassword, verifyPasswordHash } from "./passwordHash";
import { userIdForClaimedHandle } from "./vibeIdClaim";

/**
 * Password account layer (VibeWallet Phase C2).
 *
 * The backup password lives on the Better Auth credential account
 * row (providerId "credential") of the app user. The sign-in
 * identifier is the claimed VibeID handle (Phase D cache, verified
 * onchain before caching) or the verified email. There is no
 * payment code and no other sign-in name.
 *
 * Isolation rule: nothing in this module imports Privy or touches
 * wallet keys, recovery, export or provisioning. Password sign-in
 * and reset can only ever create or revoke Better Auth app
 * sessions. Signing a transaction always needs the wallet layer.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const CODE_TTL_MS = 15 * 60 * 1000;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MAX_FAILURES = 5;
const IP_MAX_FAILURES = 20;
const CODE_SEND_MAX_PER_WINDOW = 5;
const CODE_MAX_ATTEMPTS = 5;

export function isPlaceholderEmail(email: string): boolean {
  return email.endsWith("@no-email.invalid");
}

export function validPassword(password: unknown): password is string {
  return (
    typeof password === "string" &&
    password.length >= PASSWORD_MIN_LENGTH &&
    password.length <= PASSWORD_MAX_LENGTH
  );
}

export const PASSWORD_RULE_COPY =
  "Use at least 10 characters. This password opens your VibeFlow account only; it never touches your wallet keys.";

// The attempts table is created on first use so this ships without
// a manual migration step (same pattern as privy_links).
let attemptsReady: Promise<void> | null = null;
function ensureAttemptsTable(): Promise<void> {
  if (!attemptsReady) {
    attemptsReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS password_login_attempts (
          id text PRIMARY KEY,
          "userId" text,
          "ipAddress" text,
          kind text NOT NULL,
          "createdAt" timestamp NOT NULL DEFAULT now()
        )`,
      )
      .then(() => undefined)
      .catch((e) => {
        attemptsReady = null;
        throw e;
      });
  }
  return attemptsReady;
}

export function clientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip");
}

async function countAttempts(
  kind: string,
  column: "userId" | "ipAddress",
  value: string,
): Promise<number> {
  await ensureAttemptsTable();
  const since = new Date(Date.now() - LOCKOUT_WINDOW_MS);
  const rows = await db
    .select({ id: passwordLoginAttempts.id })
    .from(passwordLoginAttempts)
    .where(
      and(
        eq(passwordLoginAttempts.kind, kind),
        eq(passwordLoginAttempts[column], value),
        gt(passwordLoginAttempts.createdAt, since),
      ),
    );
  return rows.length;
}

async function recordAttempt(
  kind: string,
  userId: string | null,
  ip: string | null,
): Promise<void> {
  await ensureAttemptsTable();
  // Prune old rows on write so the table stays small.
  await db
    .delete(passwordLoginAttempts)
    .where(
      sql`${passwordLoginAttempts.createdAt} < ${new Date(Date.now() - 24 * 60 * 60 * 1000)}`,
    )
    .catch(() => undefined);
  await db.insert(passwordLoginAttempts).values({
    id: randomUUID(),
    userId,
    ipAddress: ip,
    kind,
    createdAt: new Date(),
  });
}

/**
 * Per-account lockout plus IP throttle for password sign-in:
 * 5 failed attempts per account per 15 minutes, 20 per IP.
 */
export async function signInLockedOut(
  userId: string | null,
  ip: string | null,
): Promise<boolean> {
  try {
    if (userId) {
      const failures = await countAttempts("sign-in-failed", "userId", userId);
      if (failures >= LOCKOUT_MAX_FAILURES) return true;
    }
    if (ip) {
      const failures = await countAttempts("sign-in-failed", "ipAddress", ip);
      if (failures >= IP_MAX_FAILURES) return true;
    }
  } catch (e) {
    // Limiter storage unavailable: fail closed. A storage outage
    // must not turn the lockout off; callers answer 429 and the
    // user retries once storage is back.
    console.error("signInLockedOut: attempt storage unavailable", e);
    return true;
  }
  return false;
}

export async function recordSignInFailure(
  userId: string | null,
  ip: string | null,
): Promise<void> {
  await recordAttempt("sign-in-failed", userId, ip).catch(() => undefined);
}

/**
 * Shared attempt limits for sensitive challenges (Phase C3 TOTP):
 * same table, same numbers as sign-in, 5 failures per account per
 * 15 minutes and 20 per IP, counted under their own kind so one
 * surface cannot lock out another by accident.
 */
export async function challengeLockedOut(
  kind: string,
  userId: string | null,
  ip: string | null,
): Promise<boolean> {
  try {
    if (userId) {
      const failures = await countAttempts(kind, "userId", userId);
      if (failures >= LOCKOUT_MAX_FAILURES) return true;
    }
    if (ip) {
      const failures = await countAttempts(kind, "ipAddress", ip);
      if (failures >= IP_MAX_FAILURES) return true;
    }
  } catch (e) {
    // Limiter storage unavailable: fail closed, matching sign-in.
    console.error("challengeLockedOut: attempt storage unavailable", e);
    return true;
  }
  return false;
}

export async function recordChallengeFailure(
  kind: string,
  userId: string | null,
  ip: string | null,
): Promise<void> {
  await recordAttempt(kind, userId, ip).catch(() => undefined);
}

export async function codeSendAllowed(
  userId: string,
  ip: string | null,
): Promise<boolean> {
  try {
    const byUser = await countAttempts("code-sent", "userId", userId);
    if (byUser >= CODE_SEND_MAX_PER_WINDOW) return false;
    if (ip) {
      const byIp = await countAttempts("code-sent", "ipAddress", ip);
      if (byIp >= IP_MAX_FAILURES) return false;
    }
  } catch (e) {
    // Limiter storage unavailable: fail closed, send no code.
    console.error("codeSendAllowed: attempt storage unavailable", e);
    return false;
  }
  return true;
}

export async function recordCodeSent(
  userId: string,
  ip: string | null,
): Promise<void> {
  await recordAttempt("code-sent", userId, ip).catch(() => undefined);
}

export interface AppUserRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  username: string | null;
}

/**
 * Resolve a sign-in identifier to the app user: the claimed
 * VibeID handle (Phase D) or the verified email, nothing else.
 * Matching is case-insensitive and a leading @ is ignored.
 * Returns null for anything unknown; callers answer generically
 * either way.
 */
export async function resolveIdentifier(
  identifier: string,
): Promise<AppUserRow | null> {
  const clean = identifier.trim().replace(/^@/, "").toLowerCase();
  if (!clean || clean.length > 254) return null;
  if (!clean.includes("@")) {
    // Claimed VibeID handle first (Phase D, mainnet cache verified
    // onchain before it was written).
    const claimedUserId = await userIdForClaimedHandle(clean).catch(
      () => null,
    );
    if (claimedUserId) {
      const row = await getAppUser(claimedUserId);
      if (row) return row;
    }
  }
  const columns = [userTable.email];
  for (const column of columns) {
    const [row] = await db
      .select({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        emailVerified: userTable.emailVerified,
        username: userTable.username,
      })
      .from(userTable)
      .where(sql`lower(${column}) = ${clean}`)
      .limit(1);
    if (row) return row;
  }
  return null;
}

export async function getAppUser(userId: string): Promise<AppUserRow | null> {
  const [row] = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      emailVerified: userTable.emailVerified,
      username: userTable.username,
    })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return row ?? null;
}

async function credentialRow(userId: string) {
  const [row] = await db
    .select()
    .from(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, "credential")),
    )
    .limit(1);
  return row ?? null;
}

export async function hasPassword(userId: string): Promise<boolean> {
  const row = await credentialRow(userId);
  return Boolean(row?.password);
}

export async function setPasswordHash(
  userId: string,
  password: string,
): Promise<void> {
  const hashed = await hashPassword(password);
  const existing = await credentialRow(userId);
  if (existing) {
    await db
      .update(account)
      .set({ password: hashed, updatedAt: new Date() })
      .where(eq(account.id, existing.id));
    return;
  }
  await db.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: hashed,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

export async function checkPassword(
  userId: string,
  password: string,
): Promise<boolean> {
  // Cap before Argon2: a stored password is at most
  // PASSWORD_MAX_LENGTH, so anything longer cannot match and
  // must not reach the expensive verify. Callers answer with
  // their generic mismatch error, same as a wrong password.
  if (typeof password !== "string" || password.length > PASSWORD_MAX_LENGTH) {
    return false;
  }
  const row = await credentialRow(userId);
  if (!row?.password) return false;
  return verifyPasswordHash({ hash: row.password, password });
}

/** Revoke Better Auth sessions. Privy sessions are never touched. */
export async function revokePasswordSessions(
  userId: string,
  exceptSessionToken?: string | null,
): Promise<void> {
  if (exceptSessionToken) {
    await db
      .delete(session)
      .where(
        and(
          eq(session.userId, userId),
          sql`${session.token} <> ${exceptSessionToken}`,
        ),
      );
    return;
  }
  await db.delete(session).where(eq(session.userId, userId));
}

/**
 * One-time codes for email verification and password reset, stored
 * in the Better Auth verification table. Only an HMAC of the code
 * is stored, keyed by the app secret, with a 15-minute expiry and
 * a 5-attempt cap. The code itself only ever travels by email.
 */
function codeDigest(identifier: string, code: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    // Never key the HMAC with an empty string: that would make
    // every stored code digest computable by anyone.
    throw new Error(
      "BETTER_AUTH_SECRET is not configured; cannot digest one-time codes",
    );
  }
  return createHmac("sha256", secret)
    .update(identifier + ":" + code)
    .digest("hex");
}

interface CodeRecord {
  digest: string;
  attempts: number;
}

export async function issueCode(identifier: string): Promise<string> {
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  await db
    .delete(verification)
    .where(eq(verification.identifier, identifier));
  const record: CodeRecord = {
    digest: codeDigest(identifier, code),
    attempts: 0,
  };
  await db.insert(verification).values({
    id: randomUUID(),
    identifier,
    value: JSON.stringify(record),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return code;
}

export async function verifyCode(
  identifier: string,
  code: string,
): Promise<boolean> {
  const [row] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .limit(1);
  if (!row) return false;
  if (row.expiresAt.getTime() <= Date.now()) {
    await db.delete(verification).where(eq(verification.id, row.id));
    return false;
  }
  let record: CodeRecord;
  try {
    record = JSON.parse(row.value) as CodeRecord;
  } catch {
    return false;
  }
  if (record.attempts >= CODE_MAX_ATTEMPTS) {
    await db.delete(verification).where(eq(verification.id, row.id));
    return false;
  }
  const expected = Buffer.from(record.digest, "hex");
  const actual = Buffer.from(codeDigest(identifier, code.trim()), "hex");
  const match =
    expected.length === actual.length && timingSafeEqual(expected, actual);
  if (!match) {
    record.attempts += 1;
    await db
      .update(verification)
      .set({ value: JSON.stringify(record), updatedAt: new Date() })
      .where(eq(verification.id, row.id));
    return false;
  }
  await db.delete(verification).where(eq(verification.id, row.id));
  return true;
}
