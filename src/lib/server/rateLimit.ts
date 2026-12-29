/**
 * Best-effort in-memory rate limit for V1.1 write routes.
 * Serverless instances each hold their own window, so this is a
 * brake on bursts, not a hard quota. Routes that create rows also
 * count recent rows in the database where it matters.
 */
const hits = new Map<string, number[]>();

export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    hits.set(key, arr);
    return true;
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return false;
}
