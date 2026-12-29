import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/**
 * V1.1 draft and policy tables (2026-12-29). Created on first
 * use, the same pattern as pay_links. Nothing in these tables
 * moves money: bounty and giving rows are drafts until their
 * escrow and donation contracts are live and reviewed, and the
 * automation row is a saved policy, not an execution switch.
 */
let ready: Promise<void> | null = null;
export function ensureV11Tables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS earn_bounties (
        id text PRIMARY KEY, "ownerUserId" text NOT NULL, title text NOT NULL,
        description text NOT NULL, "rewardAmount" text NOT NULL,
        status text NOT NULL DEFAULT 'draft', "deadlineAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS scheduled_automation (
        id text PRIMARY KEY, "ownerUserId" text NOT NULL, "perRunCap" text NOT NULL,
        "monthlyCap" text NOT NULL, status text NOT NULL DEFAULT 'active',
        "expiresAt" timestamp NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS creator_applications (
        id text PRIMARY KEY, "ownerUserId" text NOT NULL, handle text NOT NULL,
        pitch text NOT NULL, links text NOT NULL DEFAULT '[]',
        status text NOT NULL DEFAULT 'pending',
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS give_campaigns (
        id text PRIMARY KEY, "ownerUserId" text NOT NULL, title text NOT NULL,
        cause text NOT NULL, "goalAmount" text NOT NULL,
        status text NOT NULL DEFAULT 'draft', "endsAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/** Amount in USDC: above 0, capped, at most 6 decimal places. */
export function validUsdcAmount(value: unknown, cap: number): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (value <= 0 || value > cap) return false;
  const scaled = value * 1000000;
  return Math.abs(scaled - Math.round(scaled)) <= 0.001;
}

export function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Future date within a bounded window, or null when invalid. */
export function futureDate(value: unknown, maxDays: number): Date | null {
  if (typeof value !== "string" || !value) return null;
  const d = new Date(value);
  const t = d.getTime();
  if (Number.isNaN(t) || t <= Date.now()) return null;
  if (t > Date.now() + maxDays * 24 * 60 * 60 * 1000) return null;
  return d;
}
