// A shared cache (Cloudflare Workers Cache, Vercel CDN) returns its stored copy with an `Age` header: seconds since the copy was
// fetched. A server timestamp inside that copy (announcement schedule, maintenance window) is that much older than "now", so it
// is added back before the client uses it as the server clock. No Age (a fresh response) or a bad value = unchanged.
// Pure (no imports) so tests/lib/cacheAge.test.ts runs it under node --experimental-strip-types.
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // the longest edge TTL in use; anything above is not a real cache age

export function serverNowWithAge(serverNow: string, age: string | null): string {
  if (age === null) return serverNow;
  const value = age.trim();
  if (!/^\d{1,10}$/.test(value)) return serverNow;
  const ms = Date.parse(serverNow);
  if (Number.isNaN(ms)) return serverNow;
  const seconds = Math.min(Number(value), MAX_AGE_SECONDS);
  return seconds === 0 ? serverNow : new Date(ms + seconds * 1000).toISOString();
}
