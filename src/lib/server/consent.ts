import { randomUUID } from "crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { consentRecords } from "@/lib/db/schema";
import { CONSENT_VERSION } from "@/lib/consent";

/**
 * Consent agreement records (Haroon order, 2026-12-20).
 *
 * Registration includes an explicit agree action for the Terms
 * and Privacy version current at the time. The record is account,
 * version, timestamp. When the version changes, the latest record
 * no longer matches and the app asks again; old rows stay.
 */

let tableReady: Promise<void> | null = null;
export function ensureConsentTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS consent_records (
          id text PRIMARY KEY,
          "userId" text NOT NULL,
          version text NOT NULL,
          "createdAt" timestamp NOT NULL DEFAULT now()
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

export interface ConsentState {
  currentVersion: string;
  agreedVersion: string | null;
  agreedAt: string | null;
  needsConsent: boolean;
}

export async function consentState(userId: string): Promise<ConsentState> {
  await ensureConsentTable();
  const [latest] = await db
    .select()
    .from(consentRecords)
    .where(eq(consentRecords.userId, userId))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return {
    currentVersion: CONSENT_VERSION,
    agreedVersion: latest?.version ?? null,
    agreedAt: latest?.createdAt ? new Date(latest.createdAt).toISOString() : null,
    needsConsent: latest?.version !== CONSENT_VERSION,
  };
}

export async function recordConsent(userId: string): Promise<ConsentState> {
  await ensureConsentTable();
  const state = await consentState(userId);
  if (!state.needsConsent) return state;
  await db.insert(consentRecords).values({
    id: randomUUID(),
    userId,
    version: CONSENT_VERSION,
  });
  return consentState(userId);
}
