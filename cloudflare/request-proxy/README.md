# RoV LAB Cloudflare Request Proxy

This Worker consolidates public read-only API traffic and the Supabase REST proxy on the existing Cloudflare Worker.

## Routes

- \`/api/sb\`: allowlisted public Supabase table reads, the announcement snapshot (\`t=announcement_snapshot\`), the maintenance window (\`t=maintenance_snapshot\`, rpc \`get_maintenance\`) and hero videos (\`t=hero_videos\`).
- \`/api/public-visitors\`: approximate distinct client-IP count for the current Bangkok calendar day, sourced from Cloudflare adaptive analytics.
- \`/api/public-stats\`: rounded public account count from the \`get_public_account_count()\` RPC.
- \`/api/public-sponsors\`: published sponsor list, validated and limited to six safe fields/rows.
- \`/sb-rest/*\`: transparent Supabase PostgREST pass-through. Only allowlisted anonymous GETs are cached; user-authorized traffic and writes bypass cache.

The three public endpoints keep their existing response shapes and URLs, so the Home page does not need a client change. The Vercel handlers remain in the repository as rollback/fallback implementations until the Cloudflare routes are verified.

### Request limit failure mode: fail open

Every route of this Worker is set to **fail open** (`request_limit_fail_open: true`, changed 2026-12-02; all seven were fail closed before). The Workers Free plan allows 100,000 requests a day per account, resetting at 00:00 UTC (07:00 in Bangkok), and Workers Cache hits count. Past that limit a fail-open route skips the Worker and the request goes to Vercel, which serves the same paths: `api/sb.ts`, `api/public-*.ts` and the `/sb-rest/*` rewrite in `vercel.json`. A fail-closed route would answer Cloudflare error 1027 instead, so signed-in players could not load or save their own data until the reset. Usage for reference: 62k–79k requests a day on 29 Nov–1 Dec 2026, so only the part above 100k on a spike day would reach Vercel (Hobby: 1M edge requests a month). The deploy workflow warns about any fail-closed route (also in `action = check`, which changes nothing) and re-adds a dropped route as fail open. Its `CLOUDFLARE_API_TOKEN` needs Zone → Zone: Read and Zone → Workers Routes: Edit on rovlab.app for this, besides Account → Workers Scripts: Edit.

## Worker secrets

Set these secrets on the Worker (never commit their values):

- \`SUPABASE_URL\`: Supabase project URL.
- \`SUPABASE_ANON_KEY\`: public anon/publishable key only; never use a service-role key.
- \`CF_ANALYTICS_TOKEN\`: Cloudflare API token with read-only \`Analytics:Read\` permission for the RoV LAB zone.
- \`CF_ZONE_ID\`: RoV LAB zone ID.

The visitors endpoint returns \`{ "visitors": null }\` with \`503 no-store\` if either Cloudflare analytics setting is missing. Other endpoints do not require the Cloudflare analytics token.

## Cache policy

| Endpoint | Edge TTL | Stale-while-revalidate |
| --- | ---: | ---: |
| \`/api/public-visitors\` | 1 hour | 5 minutes |
| \`/api/public-stats\` | 24 hours | 7 days |
| \`/api/public-sponsors\` | 1 hour | 24 hours |

Errors are not cached. A per-isolate 5-minute cooldown prevents repeated upstream calls after failures; a last-good response may be served briefly when available. Visitor fallback is restricted to the same Bangkok calendar day. Sponsor fields are revalidated before being returned; links must be HTTPS and logos must be hosted on \`assets.rovlab.app\`.

Game-data TTLs are aligned with the currently deployed Worker: stable/imported data (including \`hero_stats\`, \`hero_roles\`, and \`hero_lanes\`) 6 hours; official tier lists 5 minutes. These are the legacy (`WORKERS_CACHE` off) values.

## Workers Cache + admin purge (`WORKERS_CACHE = "on"`)

`wrangler.toml` enables [Workers Cache](https://developers.cloudflare.com/workers/cache/) (`[cache] enabled = true`, Wrangler 4.69.0+) together with the `WORKERS_CACHE = "on"` variable. In that mode:

- `/api/sb` responses are cached by Workers Cache in front of the Worker (tiered: one fill serves every data center) instead of `caches.default` (one copy per data center). Edge TTL: 7 days for proxied tables, 1 hour for the announcement snapshot (it also carries the maintenance row, so the site reads both in one request) and for the maintenance-only fallback, both cut at the next scheduled announcement or maintenance start/end, no stale serving. Both snapshots carry the server time of their fetch; the site adds the response's `Age` header to it, so a cached copy still gives the right clock. Browsers get `max-age=0`, so a purge reaches visitors on their next request (the site's own localStorage cache still applies: 15 minutes for most keys, 6 hours for the hero list and draft relations).
- Each response carries `Cache-Tag: sb,sb-<table>` plus `sb-<other table>` for every proxied table embedded in `select` (e.g. hero counters embed `heroes`). The announcement snapshot is `sb,sb-announcements,sb-maintenance`, the maintenance snapshot `sb,sb-maintenance`.
- `POST /api/sb` with `{ "purge": "all" }` or `{ "purge": ["tier_list_entries", "announcements", "maintenance", ...] }` and the admin's Supabase access token (`Authorization: Bearer <token>`) purges those tags in every data center via `ctx.cache.purge()`. The Worker checks `rpc/is_admin` with that token first. It reuses the existing `/api/sb` route, so no new route is needed. Workers Cache purges always use the Free-tier rate limit (5 requests/minute, bursts up to 25), so the site batches admin saves into one purge a few seconds after the last save.
- `/sb-rest/*` responses leave the Worker as `private, no-store` (Workers Cache keys ignore `Authorization`); its own `caches.default` copy of anonymous public reads is unchanged.
- Only a plain anonymous JSON read is stored in that `caches.default` copy (`isPlainAnonVariant`: no `Range`, `Range-Unit`, `Prefer`, `Accept-Profile`/`Content-Profile`, and `Accept` empty, `*/*` or `application/json`). The upstream fill uses fixed anon headers, so a request asking for CSV, one row, a count or a single object can never be cached and served as the full JSON list (security fix 2026-12-02).
- `/api/sb?q=` must be PostgREST read syntax (`src/query.ts`, `isPostgrestReadQuery`, shared with `api/sb.ts`): one non-empty top-level `select`, known filter operators, numeric `limit`/`offset`, `order`, `or`/`and` in parentheses, at most 24 parameters. Anything else gets 400 before any cache lookup, so random parameters cannot be used as cache-busters that force a Supabase request.
- `/api/public-*` keep using `caches.default` as before.

The admin site purges automatically after saving announcements, the maintenance window, tier lists, rank icons, pro tournaments and other proxied game data (`src/services/edgeCache.ts`), and Admin → ตั้งค่า → บำรุงรักษา has a manual purge button.

### Deploy checklist (separate, explicit step)

From GitHub: **Actions → Worker deploy → Run workflow** on `main` (`action = deploy`, `confirm = yes`). It runs `wrangler deploy --strict` with the `CLOUDFLARE_API_TOKEN` secret (plus `CLOUDFLARE_ACCOUNT_ID` if set), records the Worker's zone routes before and re-adds any that disappear, then runs the smoke test: repeated `/api/sb` requests on `rovlab-request-proxy.rovlab.workers.dev` (not behind the zone's bot protection; Workers Cache keys ignore the host) must reach a `HIT`, and `rovlab.app/api/sb` must not be answered by Vercel. `action = rollback` runs `wrangler rollback` to the previous version; `action = check` runs only the smoke test. Pull requests that touch the Worker get a `wrangler deploy --dry-run` build (`worker-build.yml`).


1. `npx wrangler --version` must be 4.69.0 or newer. An older Wrangler does not apply the `[cache]` block, and `/api/sb` would then reach Supabase on every request.
2. Deploy, then request the same `/api/sb?t=...` URL twice: the second response must show `cf-cache-status: HIT`.
3. In the admin panel, press the manual purge button once and confirm it reports success; the next request for that URL should be a `MISS`, then `HIT` again.
4. Instant rollback without a deploy: set `WORKERS_CACHE` to `off` in the dashboard (back to the legacy per-data-center cache). `wrangler rollback` restores the previous version entirely.

## Preview validation

1. Set all four Worker secrets above.
2. Deploy to the workers.dev preview (do not attach production routes yet).
3. Test each endpoint twice and verify the second response is served from edge cache:
   - \`GET /api/public-visitors\`
   - \`GET /api/public-stats\`
   - \`GET /api/public-sponsors\`
4. Confirm method/query rejection, response shape, error fallback, and that sponsor rows never expose extra columns.
5. Compare bodies with the existing Vercel endpoints.

## Production cutover (separate, explicit step)

After preview validation and approval:

1. Add Cloudflare Worker routes for \`rovlab.app/api/public-visitors\`, \`rovlab.app/api/public-stats\`, and \`rovlab.app/api/public-sponsors\` (and \`www.rovlab.app\` equivalents if that hostname is actively used).
2. Keep the Vercel handlers in place for rollback until the Cloudflare routes are verified.
3. Monitor Worker errors, Vercel Function Invocations/Requests, Supabase Egress, and Cloudflare GraphQL API calls for at least 24 hours.
4. Remove the Vercel handlers only in a later cleanup after rollback is no longer needed.

Do not attach a catch-all route, change DNS, alter RLS, or use a service-role key as part of this migration.
