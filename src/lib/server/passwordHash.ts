import { hash, verify, type Algorithm } from "@node-rs/argon2";

/**
 * Password hashing for the VibeID + password layer (Phase C2).
 *
 * Better Auth defaults to scrypt. Haroon's locked requirement is
 * Argon2id, so the hasher is configured explicitly here and wired
 * into Better Auth (src/lib/auth.ts) and the account password routes.
 * Parameters follow the OWASP Password Storage Cheat Sheet first
 * recommendation for Argon2id: memory 19 MiB (19456 KiB), iterations
 * 2, parallelism 1. The library generates a fresh per-password salt
 * and encodes algorithm, parameters and salt in the stored string,
 * so parameters can be raised later without breaking old hashes.
 * Never hand-roll hashing; this module is the only entry point.
 *
 * Isolation rule: this module knows nothing about Privy or wallets.
 * A password hash can only ever prove app account access.
 */

export const ARGON2ID_PARAMS = {
  // Algorithm.Argon2id; the numeric value avoids the ambient const
  // enum, which isolatedModules cannot access.
  algorithm: 2 as Algorithm,
  memoryCost: 19456, // KiB, 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, { ...ARGON2ID_PARAMS });
}

export async function verifyPasswordHash(data: {
  hash: string;
  password: string;
}): Promise<boolean> {
  // Only Argon2id hashes exist in this system: the credential layer
  // starts in C2, so there is no legacy hash format to accept. Any
  // other stored value fails closed instead of guessing a format.
  if (!data.hash.startsWith("$argon2id$")) return false;
  try {
    return await verify(data.hash, data.password);
  } catch {
    return false;
  }
}
