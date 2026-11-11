# Cloudflare announcement cache

This Worker serves the public announcement snapshot at `https://rovlab.app/api/announcements-cache`.
It uses Cloudflare Workers Cache API (no KV, R2, Durable Object, or database migration).

## Deploy

1. In Cloudflare Dashboard, open **Workers & Pages** and create a Worker named `rovlab-announcements-cache`.
2. Paste the contents of `worker.js` into the Worker editor and deploy it.
3. Add Worker settings:
   - Variable `SUPABASE_URL`: `https://mttcdaiwuasnkqlxbeqs.supabase.co`
   - Secret `SUPABASE_ANON_KEY`: the existing Supabase anon/publishable key used by the frontend. Never use the service-role key.
4. Add a Worker Route on the active `rovlab.app` zone:
   - Route: `rovlab.app/api/announcements-cache*`
   - Worker: `rovlab-announcements-cache`
5. Deploy the matching frontend commit. Until the Worker route is active, the frontend safely falls back to its direct Supabase reads.

## Cache and safety behavior

- Only GET requests to the exact endpoint are served.
- Supabase reads use the anon/publishable key; database RLS remains the source of authorization.
- The cached payload contains only the public announcement rows and the schedule timestamps.
- Maximum cache age is 60 seconds, shortened to expire at least one second before the next scheduled start/end boundary.
- A zero-second boundary window, upstream error, invalid response, or missing Worker configuration is never cached.
- Admin clients bypass this endpoint so the admin RLS policy can continue to return drafts and archived announcements.
- Cache is per Cloudflare data center. There is no persistent storage and no additional paid storage product.
- The frontend falls back to direct Supabase reads if the Worker is unavailable or returns an invalid response.

## Verify

Request `GET /api/announcements-cache` twice. The first response should have `x-rovlab-cache: MISS`; a subsequent request in the same Cloudflare data center should show `HIT`. Check that the `max-age` value is no greater than 60 and is shorter when a schedule boundary is near.
