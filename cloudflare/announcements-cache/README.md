# Public announcement CDN cache

Public announcement data is served by the existing Vercel Edge Function at
`/api/sb?t=announcement_snapshot`. No Cloudflare Worker, KV, R2, Durable Object,
new environment variable, or database migration is required.

## Cloudflare Cache Rule

Create one Cache Rule for the active `rovlab.app` zone:

- **When incoming requests match:** URI Path equals `/api/sb` AND Query String contains `t=announcement_snapshot`
- **Cache eligibility:** Eligible for cache
- **Edge TTL:** Respect origin cache-control header (the API response supplies `s-maxage`)
- **Browser TTL:** Respect origin
- **Cache key:** Keep the default full URL/query-string cache key

Do not apply this rule to all of `/api/sb`; other proxy tables have their own TTL and access rules.
Do not cache requests containing user authorization. The announcement endpoint itself is public-only
and always uses the Supabase anon/publishable key, with RLS deciding which rows are visible.

## Cache and safety behavior

- The existing proxy fetches announcement rows and `get_announcement_schedule` in parallel and returns one public snapshot.
- Maximum shared-cache lifetime is 60 seconds, shortened to expire at least one second before the next scheduled start/end boundary.
- A zero-second boundary window, upstream error, or invalid response is never cached.
- Admin clients bypass the shared proxy and read Supabase directly, preserving access to drafts and archived rows under admin RLS.
- If the proxy is unavailable or returns invalid data, the frontend falls back to the existing direct Supabase reads.
- The proxy uses the existing anon/publishable key. Never use the service-role key.

## Verify

Request `GET https://rovlab.app/api/sb?t=announcement_snapshot` twice from the same location.
Inspect `CF-Cache-Status` on the Cloudflare response: the first request should normally be
`MISS`, followed by `HIT` while the response is fresh. Inspect `Cache-Control`: `s-maxage`
must be no greater than 60 and should be shorter when a schedule boundary is near.
