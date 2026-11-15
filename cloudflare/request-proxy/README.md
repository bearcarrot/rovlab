# RoV LAB Cloudflare Request Proxy

This Worker is a staging implementation for moving the Supabase REST proxy traffic off Vercel.

## Scope

- `/api/sb`: same public read-only table allowlist and TTLs as `api/sb.ts`, including the announcement snapshot.
- `/sb-rest/*`: transparent pass-through to the Supabase PostgREST endpoint. It preserves the incoming HTTP method, query string, authorization and PostgREST headers. It does not cache requests, so user-specific reads and writes keep their existing behavior.
- No database, R2, authentication, or Discord Bot changes.

## Deploy a non-production preview

1. Install Wrangler and authenticate to the Cloudflare account.
2. Set the two Worker secrets:
   - `SUPABASE_URL`: existing Supabase project URL
   - `SUPABASE_ANON_KEY`: existing public anon/publishable key (never service-role)
3. From this directory run `wrangler deploy`. The Worker is configured for a workers.dev preview only; there are no production routes in `wrangler.toml`.
4. Test:
   - `GET /api/sb?t=heroes&q=select%3Did%2Cslug%26limit%3D1` twice; confirm JSON and cache behavior.
   - `GET /api/sb?t=announcement_snapshot` twice; confirm schedule boundary TTL.
   - Test authenticated read, unauthenticated public read, and a harmless PostgREST write-path preflight against a staging record only. Do not run production writes during preview.
   - Confirm `/sb-rest/` forwards status, content type, `Content-Range`, `Preference-Applied`, and authorization behavior.
5. Compare response bodies and headers against the existing Vercel endpoints.

## Production cutover (not included in this PR)

Only after preview tests pass and the user approves:
- Add Cloudflare Worker routes for `rovlab.app/api/sb` and `rovlab.app/sb-rest/*`.
- Keep the existing Vercel handlers and rewrite in place as rollback targets until the cutover is verified.
- Monitor Vercel Requests, Function Invocations, Supabase Egress, and Cloudflare errors for at least 24 hours.
- Remove the Vercel routes only after rollback is no longer needed.

Do not attach a catch-all route or change DNS as part of this migration.
